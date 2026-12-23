#!/usr/bin/env bash

set -uo pipefail

host="${1:?usage: $0 <host> <admin-user> <reader-user>}"
admin="${2:?usage: $0 <host> <admin-user> <reader-user>}"
reader="${3:?usage: $0 <host> <admin-user> <reader-user>}"
share="//$host/laprizza"
category=manuals

command -v smbclient >/dev/null || { echo "smbclient not found (Fedora: dnf install samba-client)" >&2; exit 2; }

tmp="$(mktemp -d)"
chmod 700 "$tmp"
trap 'rm -rf "$tmp"' EXIT

auth_file() {
    # $1 = user, $2 = file. Password read silently, stored mode 600 for this run only.
    local password
    read -rsp "SMB password for $1: " password
    echo
    umask 077
    printf 'username = %s\npassword = %s\ndomain = WORKGROUP\n' "$1" "$password" >"$2"
}

if [[ -n "${WITHDRAWN_USER:-}" && ( "$WITHDRAWN_USER" == "$reader" || "$WITHDRAWN_USER" == "$admin" ) ]]; then
    echo "WITHDRAWN_USER must be a separate account: the reader and admin tests need theirs enabled" >&2
    exit 2
fi

auth_file "$admin" "$tmp/admin.auth"
auth_file "$reader" "$tmp/reader.auth"
printf 'username = %s\npassword = %s\ndomain = WORKGROUP\n' "$reader" "wrong-$RANDOM" >"$tmp/wrong.auth"

test_file="sys17-test-$(date +%s).txt"
echo "SYS17 test file, $(date)" >"$tmp/$test_file"
echo "SECRET=should-never-be-stored" >"$tmp/.env"

pass=0
failed=0

smb() {
    # $1 = auth file or "anonymous", rest = smbclient options/commands. Prints ok or fail:<status>.
    local auth="$1" out rc
    shift
    if [[ "$auth" == anonymous ]]; then
        out="$(smbclient "$share" -N "$@" 2>&1)"; rc=$?
    else
        out="$(smbclient "$share" -A "$auth" "$@" 2>&1)"; rc=$?
    fi
    if [[ $rc -eq 0 ]] && ! grep -q 'NT_STATUS_' <<<"$out"; then
        echo ok
    else
        echo "fail:$(grep -oE 'NT_STATUS_[A-Z_]+' <<<"$out" | head -n1)"
    fi
}

check() {
    # $1 = description, $2 = expected, $3 = actual.
    # Expected is "ok", "fail" (any refusal) or "fail:<STATUS>|<STATUS>" (refused for one
    # of these reasons only, so a test cannot pass because of an unrelated refusal).
    local matched=0
    if [[ "$2" == *:* ]]; then
        [[ "$3" =~ ^fail:(${2#fail:})$ ]] && matched=1
    else
        [[ "${3%%:*}" == "$2" ]] && matched=1
    fi
    if (( matched )); then
        printf 'PASS  %-55s (%s)\n' "$1" "$3"
        pass=$((pass + 1))
    else
        printf 'FAIL  %-55s expected %s, got %s\n' "$1" "$2" "$3"
        failed=$((failed + 1))
    fi
}

echo
echo "SYS17 share tests against $share - $(date '+%Y-%m-%d %H:%M:%S %Z')"
echo

# --- Authentication ------------------------------------------------------------
check "1. anonymous access refused"            fail "$(smb anonymous -c ls)"
check "2. wrong password refused"              fail "$(smb "$tmp/wrong.auth" -c ls)"

# --- Protocol --------------------------------------------------------------------
check "3. SMB1 refused"                        fail "$(smb "$tmp/reader.auth" --option='client max protocol=NT1' -c ls)"
# SMB 2.1 cannot encrypt. A client cannot simply switch encryption off in SMB3 (it must follow
# the server's demand), so refusing 2.1 is how a client proves that no session is unencrypted.
# The encryption actually used is shown by "sudo smbstatus" on the server.
check "4. SMB 2.1 (no encryption possible) refused" fail "$(smb "$tmp/reader.auth" --option='client max protocol=SMB2_10' -c ls)"

# --- Administrator writes -----------------------------------------------------------
check "5. admin uploads a file"                ok   "$(cd "$tmp" && smb "$tmp/admin.auth" -D "$category" -c "put $test_file")"
check "6. admin cannot store a .env file"      fail "$(cd "$tmp" && smb "$tmp/admin.auth" -D "$category" -c "put .env")"

# --- Reader reads, never writes ----------------------------------------------------
check "7. reader lists the share"              ok   "$(smb "$tmp/reader.auth" -c ls)"
check "8. reader downloads the admin's file"   ok   "$(cd "$tmp" && smb "$tmp/reader.auth" -D "$category" -c "get $test_file read-back.txt")"
check "9. reader upload denied"                "fail:NT_STATUS_ACCESS_DENIED|NT_STATUS_MEDIA_WRITE_PROTECTED" "$(cd "$tmp" && smb "$tmp/reader.auth" -D "$category" -c "put read-back.txt reader-$test_file")"
check "10. reader delete denied"               "fail:NT_STATUS_ACCESS_DENIED|NT_STATUS_MEDIA_WRITE_PROTECTED" "$(smb "$tmp/reader.auth" -D "$category" -c "rm $test_file")"
check "11. reader mkdir denied"                "fail:NT_STATUS_ACCESS_DENIED|NT_STATUS_MEDIA_WRITE_PROTECTED" "$(smb "$tmp/reader.auth" -c "mkdir reader-dir-$RANDOM")"

# --- Optional ----------------------------------------------------------------------------
if [[ -n "${ESCAPE_LINK:-}" ]]; then
    check "12. symlink out of the share not followed" fail \
        "$(cd "$tmp" && smb "$tmp/admin.auth" -c "get $ESCAPE_LINK escaped.txt")"
else
    echo "SKIP  12. symlink escape (set ESCAPE_LINK)"
fi

if [[ -n "${WITHDRAWN_USER:-}" ]]; then
    auth_file "$WITHDRAWN_USER" "$tmp/withdrawn.auth"
    check "13. withdrawn user refused"         "fail:NT_STATUS_ACCOUNT_DISABLED|NT_STATUS_LOGON_FAILURE|NT_STATUS_ACCESS_DENIED" "$(smb "$tmp/withdrawn.auth" -c ls)"
else
    echo "SKIP  13. withdrawn user (set WITHDRAWN_USER)"
fi

# --- Clean up the test file ---------------------------------------------------------------
smb "$tmp/admin.auth" -D "$category" -c "rm $test_file" >/dev/null

echo
echo "$pass passed, $failed failed"
echo "Access log on the server: sudo journalctl -t smbd_audit --since -10min"
[[ $failed -eq 0 ]]
