#!/usr/bin/env bash
# SYS16 - Installs key-only SSH on app-server, with pre-flight checks, backup and rollback.
#
#   sudo infra/self-hosted/ssh/apply-sys16.sh                     check, back up, install, reload
#   sudo infra/self-hosted/ssh/apply-sys16.sh --check             pre-flight checks only, change nothing
#   sudo infra/self-hosted/ssh/apply-sys16.sh --rollback <dir>    restore a backup made by this script
#
# Order matters. PAM files take effect at the next login, sshd config only after a
# reload. The new PAM stack has no password check, so it must never be live while
# sshd still accepts passwords: install and verify sshd first, PAM last.
# Rollback restores in the reverse order.

set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ADMIN_GROUP=laprizza-admin
MIN_ADMINS=2

SSHD_DROPIN=/etc/ssh/sshd_config.d/10-laprizza-sys16.conf
PAM_FILE=/etc/pam.d/sshd
MFA_SCRIPT=/usr/local/sbin/sys16-mfa-skip
REVOKED=/etc/ssh/revoked_keys
MANAGED=("$SSHD_DROPIN" "$PAM_FILE" "$MFA_SCRIPT" "$REVOKED")

log()  { echo "[sys16] $*"; logger -t sys16-apply -p auth.notice "$*" 2>/dev/null || true; }
fail() { echo "[sys16] ERROR: $*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || fail "run with sudo"

# --- Pre-flight: refuse anything that could lock administrators or CD out -----------
preflight() {
    local problems=0 member home with_keys=0

    getent group "$ADMIN_GROUP" >/dev/null || { echo "  - group $ADMIN_GROUP does not exist"; problems=1; }

    for member in $(getent group "$ADMIN_GROUP" | cut -d: -f4 | tr ',' ' '); do
        home="$(getent passwd "$member" | cut -d: -f6)"
        if [[ -s "$home/.ssh/authorized_keys" ]]; then
            with_keys=$((with_keys + 1))
        else
            echo "  - $member has no ~/.ssh/authorized_keys"
        fi
        [[ -f "$home/.google_authenticator" ]] \
            || echo "  ! warning: $member has no TOTP secret; denied whenever MFA is required"
    done
    (( with_keys >= MIN_ADMINS )) \
        || { echo "  - need at least $MIN_ADMINS admins with keys (recovery), found $with_keys"; problems=1; }

    if [[ -n "${SUDO_USER:-}" ]]; then
        grep -qx "$ADMIN_GROUP" <<<"$(id -nG "$SUDO_USER" | tr ' ' '\n')" \
            || { echo "  - you ($SUDO_USER) are not in $ADMIN_GROUP: you would lock yourself out"; problems=1; }
    fi

    grep -qx deploy <<<"$(id -nG deploy 2>/dev/null | tr ' ' '\n')" \
        || { echo "  - user deploy is not in group deploy: CD would be refused by AllowGroups"; problems=1; }

    for module in pam_exec.so pam_google_authenticator.so pam_faillock.so pam_time.so; do
        compgen -G "/lib/*/security/$module" >/dev/null || compgen -G "/usr/lib/*/security/$module" >/dev/null \
            || { echo "  - PAM module $module not installed"; problems=1; }
    done

    for file in sshd_config.d/10-laprizza-sys16.conf pam.d/sshd sys16-mfa-skip; do
        [[ -f "$SRC/$file" ]] || { echo "  - missing source file $SRC/$file"; problems=1; }
    done

    return "$problems"
}

# --- Effective sshd settings, as sshd itself resolves them ------------------------
verify_sshd() {
    local all deploy
    all="$(sshd -T -C user=sys16check,host=localhost,addr=127.0.0.1)"
    deploy="$(sshd -T -C user=deploy,host=localhost,addr=127.0.0.1)"

    grep -qx 'passwordauthentication no' <<<"$all" &&
    grep -qx 'permitrootlogin no' <<<"$all" &&
    grep -qx 'authenticationmethods publickey,keyboard-interactive:pam' <<<"$all" &&
    grep -qx 'allowtcpforwarding no' <<<"$all" &&
    grep -qx 'x11forwarding no' <<<"$all" &&
    grep -qx 'authenticationmethods publickey' <<<"$deploy" &&
    grep -qx 'forcecommand /usr/local/sbin/laprizza-ssh-deploy' <<<"$deploy" &&
    grep -qx 'permittty no' <<<"$deploy"
}

reload_sshd() { sshd -t && systemctl reload-or-restart ssh; }

# --- Rollback -------------------------------------------------------------------------
rollback() {
    local dir="$1" file
    [[ -f "$dir/manifest" ]] || fail "$dir is not a backup made by this script"
    log "rolling back from $dir"

    # Reverse order: PAM (password check back) before sshd (passwords allowed again).
    # revoked_keys goes last: while sshd still names it, a missing file refuses every key.
    for file in "$PAM_FILE" "$MFA_SCRIPT" "$SSHD_DROPIN" "$REVOKED"; do
        if grep -qx "present $file" "$dir/manifest"; then
            cp -a "$dir/files$file" "$file"
        elif grep -qx "absent $file" "$dir/manifest"; then
            rm -f "$file"
        fi
        if [[ "$file" == "$SSHD_DROPIN" ]]; then
            reload_sshd || fail "sshd -t failed after rollback; use the VM console"
        fi
    done
    log "rollback complete"
}

case "${1:-}" in
    --rollback) [[ -n "${2:-}" ]] || fail "usage: $0 --rollback <backup-dir>"; rollback "$2"; exit 0 ;;
    --check)    if preflight; then log "pre-flight OK"; exit 0; else fail "pre-flight failed"; fi ;;
    "")         ;;
    *)          fail "unknown option $1" ;;
esac

preflight || fail "pre-flight failed; nothing was changed"
log "pre-flight OK"

# --- Backup ---------------------------------------------------------------------------
backup="/root/sys16-backup-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$backup/files"
chmod 700 "$backup"
for file in "${MANAGED[@]}"; do
    if [[ -e "$file" ]]; then
        mkdir -p "$backup/files$(dirname "$file")"
        cp -a "$file" "$backup/files$file"
        echo "present $file" >>"$backup/manifest"
    else
        echo "absent $file" >>"$backup/manifest"
    fi
done
log "backup saved in $backup"

# --- Step 1: sshd (keys mandatory), verified before PAM changes ---------------------
[[ -e "$REVOKED" ]] || install -o root -g root -m 0644 /dev/null "$REVOKED"
install -o root -g root -m 0644 "$SRC/sshd_config.d/10-laprizza-sys16.conf" "$SSHD_DROPIN"

if ! sshd -t; then
    rollback "$backup"; fail "sshd -t rejected the configuration; restored"
fi
if ! verify_sshd; then
    rollback "$backup"; fail "effective sshd settings differ (another drop-in wins?); restored"
fi
systemctl reload-or-restart ssh
log "sshd reloaded: passwords off, key required"

# --- Step 2: MFA decision script, then the PAM stack that calls it -------------------
install -o root -g root -m 0755 "$SRC/sys16-mfa-skip" "$MFA_SCRIPT"
install -o root -g root -m 0644 "$SRC/pam.d/sshd" "$PAM_FILE"
log "PAM stack installed"

cat <<EOF

SYS16 applied. KEEP THIS SESSION OPEN.
From another terminal on your computer, run:
    infra/self-hosted/ssh/test_ssh_access.sh
Only close this session when every test passes. To undo:
    sudo $SRC/apply-sys16.sh --rollback $backup
EOF
