
#!/usr/bin/env bash
# SYS03 - Exercise the real administrative script in isolation.
set -Eeuo pipefail

cd "$(dirname "$0")/../../.."

TEST_DIR="/tmp/sys03-integration"
NETWORK_DIR="$TEST_DIR/network"
ACTIVE="$NETWORK_DIR/allowed-clients.conf"
AUDIT="$TEST_DIR/audit.log"
SCRIPT="infra/self-hosted/network/apply_allowlist.sh"
CONTAINER="sys03-test"
URL="http://127.0.0.1:8082/"

[[ $EUID -ne 0 ]] || {
    echo "Do not run this test as root." >&2
    exit 1
}

mkdir -p "$NETWORK_DIR"
touch "$TEST_DIR/sys03.lock"
: > "$AUDIT"

docker inspect "$CONTAINER" >/dev/null

MOUNT="$(docker inspect -f \
    '{{range .Mounts}}{{if eq .Destination "/etc/nginx/network"}}{{.Source}} {{.RW}}{{end}}{{end}}' \
    "$CONTAINER")"

[[ "$MOUNT" == "$NETWORK_DIR false" ]] || {
    echo "ERROR: unexpected test container mount: $MOUNT" >&2
    exit 1
}

ORIGINAL="$(mktemp)"
cp "$ACTIVE" "$ORIGINAL"

cleanup() {
    cp "$ORIGINAL" "$ACTIVE"
    docker exec "$CONTAINER" nginx -s reload >/dev/null 2>&1 || true
    rm -f "$ORIGINAL"
}
trap cleanup EXIT

http_status() {
    curl -s -o /dev/null -w '%{http_code}' "$URL"
}

assert_http() {
    local expected="$1"
    local actual
    sleep 2
    actual="$(http_status)"
    echo "HTTP $actual (expected $expected)"
    [[ "$actual" == "$expected" ]]
}

cat > "$ACTIVE" <<'EOF'
allow 127.0.0.1;
deny all;
EOF
chmod 644 "$ACTIVE"

docker exec "$CONTAINER" nginx -t
docker exec "$CONTAINER" nginx -s reload

echo "=== TEST 1: INITIAL POLICY ==="
assert_http 403

CLIENT_IP="$(docker network inspect bridge \
    --format '{{(index .IPAM.Config 0).Gateway}}')"

cat > "$TEST_DIR/valid.conf" <<EOF
allow 127.0.0.1;
allow $CLIENT_IP;
deny all;
EOF

echo "=== TEST 2: APPLY VALID POLICY ==="
"$SCRIPT" --test "$TEST_DIR/valid.conf"
assert_http 200
grep -q 'status=APPLIED' "$AUDIT"

echo "=== TEST 3: REJECT INVALID POLICY ==="
cat > "$TEST_DIR/invalid.conf" <<'EOF'
allow 999.999.999.999;
deny all;
EOF

BEFORE="$(sha256sum "$ACTIVE")"

if "$SCRIPT" --test "$TEST_DIR/invalid.conf"; then
    echo "ERROR: invalid policy accepted." >&2
    exit 1
fi

[[ "$BEFORE" == "$(sha256sum "$ACTIVE")" ]]
assert_http 200
grep -q 'status=REJECTED' "$AUDIT"

echo "=== TEST 4: SIMULATE RELOAD FAILURE ==="
cat > "$TEST_DIR/deny.conf" <<'EOF'
allow 127.0.0.1;
deny all;
EOF

BEFORE="$(sha256sum "$ACTIVE")"

if SYS03_TEST_FAIL_RELOAD=1 \
    "$SCRIPT" --test "$TEST_DIR/deny.conf"; then
    echo "ERROR: simulated failure was accepted." >&2
    exit 1
fi

[[ "$BEFORE" == "$(sha256sum "$ACTIVE")" ]]
assert_http 200
grep -q 'status=ROLLBACK' "$AUDIT"

echo "=== TEST 5: APPLY DENY POLICY ==="
"$SCRIPT" --test "$TEST_DIR/deny.conf"
assert_http 403

echo "=== AUDIT LOG ==="
cat "$AUDIT"

echo "ALL SYS03 ADMINISTRATIVE TESTS PASSED"
