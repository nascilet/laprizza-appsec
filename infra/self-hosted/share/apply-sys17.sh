#!/usr/bin/env bash

set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SHARE_ROOT=/srv/laprizza/resources
CATEGORIES=(operational-documents project-reports manuals)
ADMIN_GROUP=laprizza-admin
READ_GROUP=laprizza-share
READ_GID=2002
SMB_CONF=/etc/samba/smb.conf

log()  { echo "[sys17] $*"; logger -t sys17-apply -p auth.notice "$*" 2>/dev/null || true; }
fail() { echo "[sys17] ERROR: $*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || fail "run with sudo"

samba_version_ok() {
    # server smb encrypt needs Samba 4.15 or newer.
    local version major minor
    version="$(smbd -V | grep -oE '[0-9]+\.[0-9]+' | head -n1)"
    major="${version%%.*}"
    minor="${version#*.}"
    (( major > 4 || (major == 4 && minor >= 15) ))
}

preflight() {
    local problems=0 tool

    for tool in smbd testparm smbpasswd setfacl getfacl; do
        command -v "$tool" >/dev/null || { echo "  - $tool not found (apt install samba acl)"; problems=1; }
    done
    if command -v smbd >/dev/null && ! samba_version_ok; then
        echo "  - Samba $(smbd -V) is older than 4.15 (needed for server smb encrypt)"
        problems=1
    fi

    getent group "$ADMIN_GROUP" >/dev/null || { echo "  - group $ADMIN_GROUP does not exist (SYS16)"; problems=1; }
    [[ -f "$SRC/smb.conf" ]] || { echo "  - missing source file $SRC/smb.conf"; problems=1; }

    if getent group "$READ_GROUP" >/dev/null; then
        :
    elif getent group "$READ_GID" >/dev/null; then
        echo "  ! GID $READ_GID is taken; $READ_GROUP will get the next free GID"
    fi

    # The share must never contain the app storage, secrets or backups.
    case "$SHARE_ROOT" in
        /srv/laprizza/shared*|/opt/laprizza*|/root*|/etc*) echo "  - unsafe share path $SHARE_ROOT"; problems=1 ;;
    esac

    return "$problems"
}

verify_samba() {
    # Ask Samba which values it actually uses, defaults included.
    local -A expected=(
        ["global|server smb encrypt"]=required
        ["global|server min protocol"]=SMB3_00
        ["global|map to guest"]=Never
        ["global|restrict anonymous"]=2
        ["global|hosts deny"]=ALL
        ["laprizza|read only"]=Yes
        ["laprizza|write list"]=@$ADMIN_GROUP
        ["laprizza|guest ok"]=No
        ["laprizza|follow symlinks"]=No
        ["laprizza|wide links"]=No
    )
    local key section name actual ok=0
    for key in "${!expected[@]}"; do
        section="${key%%|*}"
        name="${key#*|}"
        actual="$(testparm -s --suppress-prompt --section-name "$section" --parameter-name "$name" 2>/dev/null)"
        if [[ "${actual,,}" != "${expected[$key],,}" ]]; then
            echo "  - [$section] $name = '$actual', expected '${expected[$key]}'"
            ok=1
        fi
    done
    return "$ok"
}

rollback() {
    local dir="$1"
    [[ -f "$dir/manifest" ]] || fail "$dir is not a backup made by this script"
    log "rolling back from $dir"

    if grep -qx "present $SMB_CONF" "$dir/manifest"; then
        cp -a "$dir/smb.conf" "$SMB_CONF"
    else
        rm -f "$SMB_CONF"
    fi

    # Never restart the previous configuration: right after "apt install samba" it is
    # Ubuntu's default one, with no network restriction. Samba stays stopped.
    systemctl disable --now smbd nmbd 2>/dev/null || true
    log "rollback complete; smbd stopped; $SHARE_ROOT and the groups were kept"
}

case "${1:-}" in
    --rollback) [[ -n "${2:-}" ]] || fail "usage: $0 --rollback <backup-dir>"; rollback "$2"; exit 0 ;;
    --check)    if preflight; then log "pre-flight OK"; exit 0; else fail "pre-flight failed"; fi ;;
    "")         ;;
    *)          fail "unknown option $1" ;;
esac

preflight || fail "pre-flight failed; nothing was changed"
log "pre-flight OK"

# --- Backup -------------------------------------------------------------------------
backup="/root/sys17-backup-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$backup"
chmod 700 "$backup"
if [[ -e "$SMB_CONF" ]]; then
    cp -a "$SMB_CONF" "$backup/smb.conf"
    echo "present $SMB_CONF" >>"$backup/manifest"
else
    echo "absent $SMB_CONF" >>"$backup/manifest"
fi
log "backup saved in $backup"

# --- Readers group ----------------------------------------------------------------------
if ! getent group "$READ_GROUP" >/dev/null; then
    if getent group "$READ_GID" >/dev/null; then
        groupadd "$READ_GROUP"
    else
        groupadd -g "$READ_GID" "$READ_GROUP"
    fi
    log "group $READ_GROUP created"
fi

# --- Shared folder: admins write, readers read, others nothing ---------------------
install -d -o root -g "$ADMIN_GROUP" -m 2770 "$SHARE_ROOT"
for category in "${CATEGORIES[@]}"; do
    install -d -o root -g "$ADMIN_GROUP" -m 2770 "$SHARE_ROOT/$category"
done
chown -R root:"$ADMIN_GROUP" "$SHARE_ROOT"
# Access ACLs for what exists, default ACLs for what will be created.
setfacl -R -m "g:$ADMIN_GROUP:rwX,g:$READ_GROUP:rX,o::-" "$SHARE_ROOT"
find "$SHARE_ROOT" -type d -exec setfacl -m "d:g:$ADMIN_GROUP:rwX,d:g:$READ_GROUP:rX,d:o::-" {} +
log "folder $SHARE_ROOT ready"

# --- Samba configuration ----------------------------------------------------------------
install -o root -g root -m 0644 "$SRC/smb.conf" "$SMB_CONF"

if ! testparm -s --suppress-prompt "$SMB_CONF" >/dev/null 2>"$backup/testparm.err"; then
    cat "$backup/testparm.err" >&2
    rollback "$backup"; fail "testparm rejected the configuration; restored"
fi
if ! verify_samba; then
    rollback "$backup"; fail "effective Samba settings differ from the expected ones; restored"
fi

# NetBIOS is disabled, so nmbd is not needed.
systemctl disable --now nmbd 2>/dev/null || true
systemctl enable smbd >/dev/null
systemctl restart smbd
log "smbd running with the SYS17 configuration"

cat <<EOF

SYS17 applied. Share: \\\\app.example.internal\\laprizza  (path $SHARE_ROOT)

For each person (once):
    sudo smbpasswd -a <user>                     # SMB password, separate from SSH
    sudo usermod -aG $READ_GROUP <user>          # readers (admins are already in $ADMIN_GROUP)
  Readers who are not administrators get no shell:
    sudo useradd -M -s /usr/sbin/nologin -G $READ_GROUP <user>

Test from your computer:
    infra/self-hosted/share/test_share_access.sh
To undo:
    sudo $SRC/apply-sys17.sh --rollback $backup
EOF
