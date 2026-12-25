# Security review of the self-hosted infrastructure (SYS user stories)

The SYS user stories of the course project built a self-hosted deployment on a Linux virtual
server: network allowlist, firewall, key-only SSH with conditional MFA, replicated SPA behind an
entry proxy, zero-downtime deployment with rollback, encrypted local, off-site and cloud
backups, failure alerts, automated restore tests and an SMB share. That code now lives in
[`infra/self-hosted/`](../../infra/self-hosted/); the same controls on Azure are described in
[`infra/azure/README.md`](../../infra/azure/README.md).

Every script was read line by line against its acceptance criteria and against OWASP Top 10:2025,
CIS-style Linux hardening and the OpenSSH, Samba and Nginx documentation. The automated tests of
each story were run again after the changes (results at the end).

## Findings

| ID | Story | Finding | Severity | Category | Status |
|---|---|---|---|---|---|
| INF-01 | SYS03 | The allowlist validator accepted `allow 0.0.0.0/0;` or `::/0`, which opens the application to the whole Internet while the file still passes as an allowlist | Medium | A01 Broken Access Control | Fixed |
| INF-02 | SYS16 | Administrator keys could open TCP, agent, X11 and tunnel forwarding, turning the server into a pivot into the internal network; the deploy key was restricted only by options in its `authorized_keys` line | Low | A02 Security Misconfiguration | Fixed |
| INF-03 | SYS08/SYS18 | The database image was the floating tag `mongo:7`. The deployment never upgrades an image it already has, so a server stays on whatever patch it pulled first (7.0.43 here, while 7.0.50 was current) | Low | A03 Software Supply Chain Failures | Fixed |
| INF-04 | SYS13/SYS18 | Cloud backups derived their key with OpenSSL's default 10,000 PBKDF2 iterations; the hourly backups (SYS08) already used 100,000 | Low | A04 Cryptographic Failures | Fixed |
| INF-05 | SYS08/SYS13 | Backups are encrypted with AES-256-CBC (`openssl enc`), which is not authenticated: a modified archive is noticed only through the gzip CRC and the SHA-256 marker stored next to it | Low | A04 Cryptographic Failures | Recommendation; the Azure job keeps the format: RA-04 |
| INF-06 | SYS01 | Images are pulled by tag (`<image>:<commit>`), not by digest, and are not signed, so a registry that serves a different image under the same tag is not detected | Low | A08 Software or Data Integrity Failures | Fixed on Azure (digests); recommendation for self-hosted |
| INF-07 | all | Host names and addresses of the institution's internal network (servers, CI runner, off-site backup host), the storage account and the registry organisation were in scripts and documents | Info | A02 Security Misconfiguration | Removed from the portfolio |
| INF-08 | SYS12 | The self-hosted entry proxy runs the official `nginx-unprivileged` image unchanged (configuration mounted, so a release reloads it instead of recreating it), and that image carries OS-package CVEs | Low | A03 Software Supply Chain Failures | Fixed on Azure (rebuilt with `apk upgrade` every release, 0 fixable); recommendation for self-hosted |

### INF-01 - Allowlist accepted "everyone" (Medium)

**Evidence.** `validate_allowlist.py` checked syntax, duplicates and the final `deny all;`, so
`allow 0.0.0.0/0;` was valid, and `apply_allowlist.sh` would have installed it with a
successful audit entry. The repository policy test only checked the versioned file, not what an
administrator could apply.

**Fix.** A rule wider than /8 (IPv4) or /32 (IPv6) is refused with a clear message; tests cover
`0.0.0.0/0`, `0.0.0.0/1`, `128.0.0.0/7`, `::/0`, `2000::/3` and the widest accepted networks.

### INF-02 - SSH forwarding (Low)

**Fix.** `X11Forwarding`, `AllowTcpForwarding`, `AllowStreamLocalForwarding`, `PermitTunnel`
and `GatewayPorts` are off. The `deploy` user gets `ForceCommand` (the restricted deployment
command), `DisableForwarding` and `PermitTTY no` from `sshd` itself, so a key added without
options still reaches nothing else. `apply-sys16.sh` checks the effective settings with
`sshd -T` before it continues, and the drop-in was validated with `sshd -t`/`sshd -T`.

### INF-03 - Floating database image (Low)

**Fix.** `mongo:7.0.50` everywhere (Compose, CI, E2E, restore test). The restore test uses the
same version as the live database. Upgrades now arrive as reviewed Dependabot pull requests.

### INF-04 - Key derivation of cloud backups (Low)

**Fix.** `-iter 100000` in the cloud backup, the restore test and its test fixture, as in the
hourly backup. Copies made before the change are decrypted with `-iter 10000`.

### INF-05 - Unauthenticated backup encryption (Low)

CBC without a MAC is malleable. The practical risk is low: an attacker needs write access to
the backup storage, changes cannot be targeted without the key, the restored dump must still
pass gzip, `mongorestore` and the SYS18 integrity checks, and blob versioning keeps the
original. The recommended fix is an authenticated format (`age` or OpenPGP with AEAD), which
changes the restore procedure of every existing copy. The Azure backup job writes the same
format, so there it is an accepted risk (RA-04).

## Recommendations for the self-hosted deployment

This repository does not operate the course server, so these are left as recommendations for
whoever runs `infra/self-hosted`:

| Item | Recommendation |
|---|---|
| INF-05 | Encrypt new copies with an authenticated format (`age`, or OpenPGP with AEAD) and keep `openssl enc -d` only to read older copies |
| INF-06 | Sign images in CI (Cosign keyless) and run `cosign verify` in `deploy.sh`, or deploy by digest as the Azure pipeline does |
| INF-08 | Build the proxy image in CI from the official one plus `apk upgrade`, scan it, and keep the reload-based deployment |

## What is well implemented

| Story | Control | Assessment |
|---|---|---|
| SYS01 | Forced-command deployment over SSH, SHA-only arguments, lock shared with SYS03, health-checked release with automatic rollback, failure logs `600` | Sound; least privilege for the CI runner |
| SYS02 | Two layers: host firewall (`DOCKER-USER`, because ufw does not filter Docker-published ports) and the Nginx allowlist with 403 and logs; 10-minute auto-rollback of firewall changes | Sound; the Docker/ufw bypass is a classic mistake that was avoided |
| SYS03 | Validated, staged, syntax-tested on the deployed image, atomic, audited and rolled back on failure; only the installed root command works in production | Sound (plus INF-01) |
| SYS08 | Consistent dump, encrypted archive validated before success, retention, off-site copy with a restricted account, erasure register re-applied after restore | Sound (see INF-05) |
| SYS12 | Two SPA replicas, passive health checks, retry on another replica, graceful reloads; proven by kill/hang/replace tests with zero failed requests | Sound |
| SYS13 | Daily dump encrypted before upload, SAS token that cannot delete, blob versioning, download-and-compare validation, same-day rerun protection | Sound (see INF-04, INF-05) |
| SYS15 | Syslog with severities, persistent alerts shown at admin login, independent alerts per job, overdue detection | Sound |
| SYS16 | Keys only, no root login, `AllowGroups`, revocation list, TOTP after any recent failure, pre-flight checks that refuse to lock admins out, ordered install and rollback | Sound (plus INF-02) |
| SYS17 | SMB3 with mandatory encryption and signing, NTLMv2 only, no guests, read-only with admin-only writes, no symlinks, vetoed secret files, full audit log, dedicated folder outside the application storage | Sound |
| SYS18 | Restore into a container with no network and no volume, integrity and business queries, erasures re-applied, evidence kept, alert raised and cleared | Sound |

## Verification

| Test | Result |
|---|---|
| `network/test_validate_allowlist.py`, `test_allowlist_policy.py` | 31 passed |
| `network/test_network_access.sh` (allowlist on the real proxy, SYS02/SYS03) | all passed |
| `proxy/test_spa_failover.sh` (SYS12) | all passed, no failed request |
| `deploy/test_deploy.sh` (SYS01, release, failed release and rollback) | all passed |
| `backup/test_backup_alerts.sh`, `test_cloud_backup.sh`, `test_restore_test.sh`, `test_restore_checks.sh` | 39, 23, 69 and 27 passed |
| `sshd -t` / `sshd -T` on the SYS16 drop-in | valid; effective settings as expected |

`ssh/test_ssh_access.sh`, `share/test_share_access.sh` and `network/test_apply_allowlist.sh`
need the real server and were not run here.
