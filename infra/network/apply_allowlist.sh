
#!/usr/bin/env bash
# SYS03 - Validated and audited network allowlist updates.
set -Eeuo pipefail
umask 077

usage() {
    echo "Usage: $0 [--test] /path/to/candidate.conf" >&2
    exit 2
}

MODE="production"
if [[ "${1:-}" == "--test" ]]; then
    MODE="test"
    shift
fi
[[ $# -eq 1 ]] || usage

CANDIDATE="$1"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

if [[ "$MODE" == "production" ]]; then
    [[ $EUID -eq 0 ]] || {
        echo "ERROR: root required." >&2
        exit 1
    }
    [[ "$SCRIPT_DIR" == "/usr/local/sbin" ]] || {
        echo "ERROR: use the installed administrative command." >&2
        exit 1
    }

    NETWORK_DIR="/opt/laprizza/network"
    VALIDATOR="/usr/local/lib/laprizza/validate_allowlist.py"
    AUDIT_LOG="/var/log/laprizza-allowlist.log"
    LOCK_FILE="/opt/laprizza/.deploy.lock"
    CONTAINER="laprizza-proxy-1"
    ACTOR="${SUDO_USER:-root}"
else
    # Fixed, isolated development environment.
    [[ $EUID -ne 0 ]] || {
        echo "ERROR: do not run test mode as root." >&2
        exit 1
    }
    [[ "$SCRIPT_DIR" != "/usr/local/sbin" ]] || {
        echo "ERROR: test mode unavailable in installed command." >&2
        exit 1
    }

    # The automated harness (test_network_access.sh) uses its own directory
    # and container so that it never touches a manual test environment.
    TEST_DIR="${SYS03_TEST_DIR:-/tmp/sys03-integration}"
    NETWORK_DIR="$TEST_DIR/network"
    VALIDATOR="$SCRIPT_DIR/validate_allowlist.py"
    AUDIT_LOG="$TEST_DIR/audit.log"
    LOCK_FILE="$TEST_DIR/sys03.lock"
    CONTAINER="${SYS03_TEST_CONTAINER:-sys03-test}"
    ACTOR="$(id -un)"
fi

ACTIVE_FILE="$NETWORK_DIR/allowed-clients.conf"
# SYS12: the allowlist belongs to the entry proxy, which runs this configuration
# (mounted from the release, infra/proxy/nginx)
NGINX_CONF_DIR="/etc/nginx/laprizza"
NGINX_CONF="$NGINX_CONF_DIR/proxy.conf"
STAGED=""
BACKUP=""
CHANGED=0
COMMITTED=0

audit() {
    local status="$1"
    local detail="$2"
    printf '%s actor=%q status=%q detail=%q\n' \
        "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
        "$ACTOR" "$status" "$detail" >> "$AUDIT_LOG"
}

reject() {
    audit "REJECTED" "$1"
    echo "REJECTED: $1" >&2
    exit 1
}

fail() {
    audit "FAILED" "$1"
    echo "ERROR: $1" >&2
    exit 1
}

reload_nginx() {
    docker exec "$CONTAINER" nginx -c "$NGINX_CONF" -s reload
}

rollback() {
    if [[ "$CHANGED" -eq 1 && -n "$BACKUP" && -f "$BACKUP" ]]; then
        if mv -f -- "$BACKUP" "$ACTIVE_FILE" &&
           docker exec "$CONTAINER" nginx -t -c "$NGINX_CONF" &&
           reload_nginx; then
            CHANGED=0
            audit "ROLLBACK" "Previous configuration restored; reload requested"
        else
            audit "CRITICAL" "Rollback failed; administrator intervention required"
            echo "CRITICAL: rollback failed." >&2
        fi
    fi
}

cleanup() {
    local status=$?
    trap - EXIT
    if [[ "$COMMITTED" -eq 0 ]]; then
        rollback
    fi
    [[ -z "$STAGED" ]] || rm -f -- "$STAGED"
    [[ -z "$BACKUP" ]] || rm -f -- "$BACKUP"
    exit "$status"
}
trap cleanup EXIT

[[ -d "$NETWORK_DIR" ]] || fail "Network directory missing"
[[ -f "$ACTIVE_FILE" ]] || fail "Active allowlist missing"
[[ -f "$VALIDATOR" ]] || fail "Validator missing"

# The lock must already exist. Never replace the SYS01 lock inode.
[[ -f "$LOCK_FILE" && ! -L "$LOCK_FILE" ]] ||
    fail "Lock file missing or unsafe"

exec 9>>"$LOCK_FILE"
flock -x 9

[[ -f "$CANDIDATE" && ! -L "$CANDIDATE" ]] ||
    reject "Candidate missing or symbolic link"

[[ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null)" == "true" ]] ||
    fail "Proxy container not running"

MOUNT="$(docker inspect -f \
    '{{range .Mounts}}{{if eq .Destination "/etc/nginx/network"}}{{.Source}} {{.RW}}{{end}}{{end}}' \
    "$CONTAINER")"

[[ "$MOUNT" == "$NETWORK_DIR false" ]] ||
    fail "Expected read-only network directory mount missing"

docker exec "$CONTAINER" \
    grep -Fq "include /etc/nginx/network/allowed-clients.conf;" "$NGINX_CONF" ||
    fail "Proxy configuration does not include the allowlist"

CONF_SOURCE="$(docker inspect -f \
    '{{range .Mounts}}{{if eq .Destination "'"$NGINX_CONF_DIR"'"}}{{.Source}}{{end}}{{end}}' \
    "$CONTAINER")"
[[ -n "$CONF_SOURCE" ]] ||
    fail "Proxy configuration mount missing"

STAGED="$(mktemp "$NETWORK_DIR/.sys03-staged.XXXXXX")"
BACKUP="$(mktemp "$NETWORK_DIR/.sys03-backup.XXXXXX")"

cp -- "$CANDIDATE" "$STAGED" ||
    fail "Cannot copy candidate"

python3 "$VALIDATOR" "$STAGED" ||
    reject "Invalid allowlist"

grep -Eq '^[[:space:]]*allow[[:space:]]+127\.0\.0\.1;([[:space:]]*(#.*)?)?$' "$STAGED" ||
    reject "Missing localhost health-check rule"

chmod 644 "$STAGED"

IMAGE="$(docker inspect -f '{{.Config.Image}}' "$CONTAINER")"

# Validate with the deployed image before modifying the live file.
# Without a network: the name of the replicas is given a placeholder address
docker run --rm --network none --add-host frontend:127.0.0.1 --entrypoint nginx \
    --mount "type=bind,src=$CONF_SOURCE,dst=$NGINX_CONF_DIR,readonly" \
    --mount "type=bind,src=$STAGED,dst=/etc/nginx/network/allowed-clients.conf,readonly" \
    "$IMAGE" -t -c "$NGINX_CONF" ||
    reject "Candidate failed isolated Nginx syntax test"

cp -- "$ACTIVE_FILE" "$BACKUP" ||
    fail "Cannot back up current policy"

# The restored policy must be readable by unprivileged Nginx.
chmod 644 "$BACKUP" ||
    fail "Cannot set backup permissions"

OLD_HASH="$(sha256sum "$ACTIVE_FILE" | cut -d ' ' -f 1)"
NEW_HASH="$(sha256sum "$STAGED" | cut -d ' ' -f 1)"

if [[ "$OLD_HASH" == "$NEW_HASH" ]]; then
    COMMITTED=1
    audit "UNCHANGED" "sha256=$NEW_HASH"
    echo "UNCHANGED: policy already active."
    exit 0
fi

mv -f -- "$STAGED" "$ACTIVE_FILE" ||
    fail "Cannot install candidate"
STAGED=""
CHANGED=1

docker exec "$CONTAINER" nginx -t -c "$NGINX_CONF" ||
    fail "Live Nginx syntax check failed"

# Controlled failure injection, available only in local test mode.
if [[ "$MODE" == "test" && "${SYS03_TEST_FAIL_RELOAD:-0}" == "1" ]]; then
    fail "Simulated reload failure"
fi

reload_nginx ||
    fail "Nginx reload command failed"

COMMITTED=1
CHANGED=0

audit "APPLIED" "old=$OLD_HASH new=$NEW_HASH reload=requested"
echo "SUCCESS: policy installed; Nginx reload requested."
echo "SHA256: $NEW_HASH"
