#!/usr/bin/env bash
# SYS16 - Checks permitted and denied SSH access from a client (your computer).
#
#   infra/self-hosted/ssh/test_ssh_access.sh <host> <user> [private-key]
#
# Optional, set in the environment:
#   REVOKED_KEY=<path>  a private key whose public key is listed in /etc/ssh/revoked_keys
#   DEPLOY_KEY=<path>   the CD runner key, to confirm deployment still works (run on deploy-runner)
#
# Run it with no recent failed logins for <user>: test 1 needs the key alone to be
# enough. The script then makes a failed attempt on purpose, which requires the TOTP
# code for <user> during the next 15 minutes (that is what test 5 checks).

set -uo pipefail

host="${1:?usage: $0 <host> <user> [private-key]}"
user="${2:?usage: $0 <host> <user> [private-key]}"
key="${3:-$HOME/.ssh/id_ed25519}"
[[ -r "$key" ]] || { echo "cannot read key $key" >&2; exit 2; }

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

pass=0
failed=0

# Only the key given with -i is used: no agent, no other default keys, no prompts.
ssh_try() {
    # $1 = login, $2 = key or "none", rest = extra ssh options. Prints a class:
    #   in            logged in
    #   mfa-required  key accepted, server asks for keyboard-interactive (TOTP)
    #   key-refused   publickey was the only method left and it failed
    #   other:<text>  anything else (network, host key, ...)
    local login="$1" k="$2" out
    shift 2
    local opts=(-o BatchMode=yes -o ConnectTimeout=10 -o IdentityAgent=none -o IdentitiesOnly=yes)
    if [[ "$k" == none ]]; then
        opts+=(-o PubkeyAuthentication=no)
    else
        opts+=(-i "$k")
    fi
    if out="$(ssh "${opts[@]}" "$@" "$login@$host" true 2>&1)"; then
        echo in
    elif grep -q 'Permission denied (keyboard-interactive)' <<<"$out"; then
        echo mfa-required
    elif grep -q 'Permission denied (publickey)' <<<"$out"; then
        echo key-refused
    else
        echo "other:$(tail -n1 <<<"$out")"
    fi
}

check() {
    # $1 = description, $2 = expected class, $3 = actual class
    if [[ "$3" == "$2" ]]; then
        printf 'PASS  %-58s (%s)\n' "$1" "$3"
        pass=$((pass + 1))
    else
        printf 'FAIL  %-58s expected %s, got %s\n' "$1" "$2" "$3"
        failed=$((failed + 1))
    fi
}

echo "SYS16 access tests against $user@$host - $(date '+%Y-%m-%d %H:%M:%S %Z')"
echo

# 1. Authorized key, no recent failure: in without a code.
check "1. authorized key logs in" in "$(ssh_try "$user" "$key")"

# 2. No key at all: the server must offer nothing but publickey.
methods="$(ssh -v -o BatchMode=yes -o ConnectTimeout=10 -o PubkeyAuthentication=no \
    -o PreferredAuthentications=password,keyboard-interactive \
    "$user@$host" true 2>&1 | sed -n 's/.*Authentications that can continue: //p' | head -n1)"
check "2. server offers only publickey (no password)" publickey "${methods:-none}"
check "2b. password / keyboard-interactive login refused" key-refused \
    "$(ssh_try "$user" none -o PreferredAuthentications=password,keyboard-interactive)"

# 3. root is refused, even with a key.
check "3. root login refused" key-refused "$(ssh_try root "$key")"

# 4. A key the server has never seen.
ssh-keygen -q -t ed25519 -N '' -C sys16-unknown -f "$tmp/unknown"
check "4. unknown key refused" key-refused "$(ssh_try "$user" "$tmp/unknown")"

# 5. After the failure in 4, the authorized key alone is no longer enough.
check "5. after a failure, key alone needs the TOTP code" mfa-required "$(ssh_try "$user" "$key")"

# 6. Revoked key (optional).
if [[ -n "${REVOKED_KEY:-}" ]]; then
    check "6. revoked key refused" key-refused "$(ssh_try "$user" "$REVOKED_KEY")"
else
    echo "SKIP  6. revoked key refused (set REVOKED_KEY)"
fi

# 7. CD deployment still works (optional, from the runner).
if [[ -n "${DEPLOY_KEY:-}" ]]; then
    reply="$(ssh -o BatchMode=yes -o ConnectTimeout=10 -o IdentityAgent=none -o IdentitiesOnly=yes \
        -i "$DEPLOY_KEY" "deploy@$host" ping 2>&1 | tail -n1)"
    check "7. deploy forced command still answers" laprizza-deploy-ready "$reply"
else
    echo "SKIP  7. deploy forced command (set DEPLOY_KEY, run on deploy-runner)"
fi

echo
echo "$pass passed, $failed failed"
echo "Note: TOTP is now required for $user for about 15 minutes (test 4 was a real failure)."
[[ $failed -eq 0 ]]
