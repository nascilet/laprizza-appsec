# LaPrizza on Azure

The course project ran on a self-hosted Linux server ([`infra/self-hosted`](../self-hosted/), the
SYS user stories). This folder deploys the same application to **Azure Container Apps**, defined
entirely in code ([`main.bicep`](main.bicep)) and hardened with the same intent: nothing is
reachable that does not need to be, no secret lives outside Key Vault, every identity can do one
job, and every image that runs is the one that was scanned.

## Architecture

```mermaid
flowchart LR
    user([Browser]) -- HTTPS only --> ingress[Container Apps ingress<br/>TLS, IP allowlist]
    subgraph env[Container Apps environment - encrypted peer traffic]
        ingress --> proxy[laprizza<br/>entry proxy, nginx]
        proxy -- /api --> backend[laprizza-backend<br/>internal]
        proxy -- / --> spa[laprizza-frontend<br/>internal]
        backend --> planning[laprizza-planning<br/>internal]
        job[laprizza-backup<br/>scheduled job]
    end
    backend -- TLS, readWrite user --> db[(MongoDB Atlas M0<br/>on Azure, access list)]
    job -- TLS, read-only user --> db
    job -- managed identity --> blob[(Blob Storage<br/>immutable, no keys)]
    backend -- SMB 3 --> files[(Azure Files<br/>shared documents)]
    kv[Key Vault] -. secrets by managed identity .-> backend & planning & job
    acr[Container Registry] -. images by digest, managed identity .-> env
    env -- logs --> la[Log Analytics] -- backup alert --> owners([Subscription owners])
    gh[GitHub Actions] -- OIDC, no secret --> acr & env
```

## From the self-hosted controls to Azure

| Self-hosted (SYS) | Azure | Notes |
|---|---|---|
| SYS02 host firewall + Nginx allowlist | Ingress IP restrictions on the only external app (`ALLOWED_CLIENT_CIDRS`) | Empty by default, so the portfolio is reachable; one variable restricts it |
| SYS12 entry proxy + 2 SPA replicas, passive health checks | Same proxy image; the platform balances replicas and restarts failed ones (liveness/readiness probes) | Back end kept at 1 replica: lockout and rate limits are in memory |
| SYS01 SSH forced-command deployment, SHA-tagged images, rollback | GitHub Actions with OIDC, Trivy gate, images pinned **by digest**, single-revision rollout | Rollback: activate the previous revision (`az containerapp revision activate`) |
| SYS01 `.env` with mode 600 on the server | Key Vault (RBAC, soft delete, purge protection), read by managed identities | No secret in images, Bicep outputs, Git or command lines |
| SYS16 key-only SSH, TOTP, `sudo` logs | No server to log in to. Management through Azure (Entra ID with MFA); every change in the Activity Log | The attack surface of SSH is gone |
| SYS08/SYS13 encrypted dumps, SAS that cannot delete, versioning | Scheduled job, same encrypted format; managed identity instead of a SAS; storage refuses shared keys; **WORM** immutability for 7 days; 30-day lifecycle | A compromised job cannot delete or overwrite a backup |
| SYS15 alerts at admin login | Log alert (failed or missing backup in 26 h) to the subscription owners | Auto-resolves after the next validated backup |
| SYS18 restore test into an isolated database | `infra/self-hosted/backup/laprizza-restore-test.sh` reads the same format | Not scheduled on Azure (one free cluster per project) |
| SYS17 SMB share with encryption and audit | Azure Files (SMB 3, encrypted at rest and in transit), mounted only by the back end | Not exposed to users: the SPA's shared-resources feature (SYS04) is the access path |
| GDP01 privacy access log | Same log format, sent to Log Analytics (30 days, daily cap) | |

## Security decisions

| Decision | Why |
|---|---|
| MongoDB Atlas instead of Azure DocumentDB | DocumentDB's free tier was tried first and rejected: it does not implement collations in indexes, which the back end's case-insensitive unique indexes need (`createIndex.collation is not implemented yet`). Atlas runs MongoDB itself, on Azure infrastructure, and has a permanent free tier |
| Least-privilege database users (`atlas.sh`) | The application has `readWrite` on the `laprizza` database only, the backup job `read` only, both scoped to the one cluster. Random passwords go to Atlas on standard input and to Key Vault, never on a command line |
| Three managed identities: `apps` (pull images, read app secrets), `backup` (two secrets, one blob container), `github` (push images, update the five apps) | A compromise of one component does not give the others' rights. The pipeline cannot read secrets or the database |
| Internal ingress for the SPA, back end and planning service | Only the proxy is published, as on the server |
| Peer traffic encryption in the environment | Proxy -> back end -> planning traffic is encrypted although it never leaves the environment |
| Atlas access list and backups storage limited to the environment's egress addresses | Narrows access from the whole Internet to the region's Container Apps egress pool (181 addresses, shared with other customers): defence in depth, not isolation. TLS and SCRAM credentials stay the main barrier; a NAT gateway with a dedicated address would make it exclusive (about 32 USD a month). Both lists change only when the pool changes; the access list is set before new revisions start |
| Backups storage in another region (Italy North) | An off-site copy, as SYS13 was on the server: losing the application's region does not lose the backups. It is also what makes its IP rules work: Azure Storage does not apply them to traffic from its own region, which travels over the Azure network instead of the egress addresses (the first backup run in France Central was refused with 403 for that reason) |
| Backups storage: `allowSharedKeyAccess: false`, OAuth by default, no public blobs, TLS 1.2 | No key or SAS exists that could leak |
| Images pinned by digest, built and scanned in the same job | Closes INF-06 of the infrastructure review: a re-tagged image is never picked up |
| Budget alerts (80 % actual, 100 % forecast) to the owners | Cost is also an availability risk on a student subscription |

## Accepted trade-offs

| Item | Reason |
|---|---|
| The database is a managed service outside the Azure subscription (MongoDB Atlas) | Its data runs on Azure in West Europe, but its access is governed by the Atlas organisation (its own MFA), not by Entra ID; the connection strings are kept in Key Vault like every other secret |
| Key Vault and Storage have public endpoints (with RBAC, no keys) | Private endpoints need a virtual network and add cost; the data plane still requires Entra ID |
| Azure Files is mounted with its account key and the account has no network restriction | Container Apps mounts SMB shares only with the key, and from its platform infrastructure, so a storage firewall blocks the mount (tested). The account holds nothing but the shared documents; SMB 3 encryption, double encryption at rest, TLS 1.2 (RA-07) |
| Apps scale to zero by default (`MIN_REPLICAS=0`) | Keeps the student credit; the first request after an idle period waits for a cold start |
| Free database tier (M0): shared hardware, 512 MB, no cloud backups or private endpoint | A replica set of three nodes all the same; data loss is covered by the daily encrypted backup job |
| Invitation e-mails go to an Ethereal test inbox | The back end refuses to start without SMTP settings (fail-fast configuration). Ethereal captures messages without delivering them, so the demo never mails real people; a real relay is one parameter (`smtpHost`) and two Key Vault secrets |

## Tested before it is deployed

[`smoke-local.sh`](smoke-local.sh) runs the five images on one machine the way Container Apps
runs them: each app's environment read from `main.bicep`, the internal names on port 80 behind
forwarders that append to `X-Forwarded-For` like the platform's ingress, the headers of the
external ingress, and MongoDB 8 as a replica set with the two users of `atlas.sh`. It checks
health, security headers, the session cookie, the client address the back end records, the
least privilege of both database users, a backup dump, and runs the 22-case penetration test.
The deploy workflow runs it on the exact images it is about to push.

What it caught before the first real deployment: with `TRUST_PROXY=1` the back end took the entry
proxy's address for the client, because the internal ingress adds a hop. Rate limits, account
lockout and security events would have treated every user as one address. `TRUST_PROXY=2` is
right whether the ingress adds the hop or not, and cannot be spoofed: the entry proxy replaces
`X-Forwarded-For` with the address the external ingress reports.

## Verified in production (2026-12-25)

| Check | Result |
|---|---|
| HTTP to HTTPS, security headers on the SPA and the API (CSP, HSTS, `nosniff`, `DENY`, `no-store` on the API) | As designed |
| Client address recorded by the back end for a failed sign-in (read from the database with the read-only user) | The real client address |
| Penetration test, 22 cases ([report](../../security/reports/pentest-results-azure.md)) | 22/22 secure |
| OWASP ZAP baseline ([report](../../security/reports/zap/baseline-azure.html)) | 0 FAIL, 0 WARN, 64 PASS; INFO only for documented decisions (RA-02, cacheable public files) |
| Backup job, started by hand | Dump with the read-only Atlas user, encrypted, uploaded to Italy North, downloaded and compared, marker written; a second run the same day is skipped in 1 s |
| Backups storage from outside the allowed addresses | Refused (403) |
| Atlas | MongoDB 8.0.40 on Azure West Europe; access list = the 181 egress addresses; two users, `readWrite` and `read` on `laprizza` only |

What the first production runs found, and how it was fixed: the backups storage in the
application's region refused the job (same-region traffic ignores IP rules, so it moved to
another region); the job's existence check used `curl -X HEAD`, which waited about three minutes
for a body that never comes (now `--head`); ZAP over HTTPS flagged the SPA's HTML without a
cache policy (now revalidated on every visit, hashed bundles immutable).

## Deploy

```bash
az login && atlas auth login                              # Azure and MongoDB Atlas accounts
GITHUB_REPOSITORY=<owner>/<repo> infra/azure/deploy.sh   # platform, database, images, apps
infra/azure/deploy.sh --images                           # new images only
infra/azure/destroy.sh                                   # delete everything
```

The first run generates every secret into Key Vault. To sign in to the deployed application as
the manager (for the DAST scan or a demo):

```bash
az keyvault secret show --vault-name <vault> -n bootstrap-manager-password --query value -o tsv
```
