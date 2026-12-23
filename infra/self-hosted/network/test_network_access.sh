#!/usr/bin/env bash
# SYS02 / SYS03 - Self-contained integration tests of the network access policy.
#
# Runs the entry proxy as in Compose (its fixed image with the repository
# infra/proxy/nginx mounted) in front of one SPA replica named "frontend" (a throw-away
# copy of the frontend image with the repository nginx.conf, SYS12), with an upstream stub named
# "backend" and two clients with fixed addresses on a private Docker network:
#
#   172.31.250.10  approved client (DEI LAN / VPN stand-in)
#   172.31.250.20  unapproved client (external network stand-in)
#
# SYS02: approved access, denied SPA and API access, denial logging, forwarding
#        headers that cannot bypass the rules, configuration validity.
# SYS03: the real administrative script (apply_allowlist.sh --test) applies a
#        valid policy without restarting the proxy, rejects invalid ones keeping
#        the last valid policy, rolls back a failed reload, audits every attempt
#        and refuses the production mode to non-root users.
#
# Everything uses its own names (lpz-net-test-*) and is removed at the end; a
# manual sys03-test environment is never touched. Requires Docker and Python 3.
# Do not run as root.
set -Eeuo pipefail

cd "$(dirname "$0")/../../.."
REPO="$(pwd)"

BASE_IMAGE="${NETWORK_TEST_BASE_IMAGE:-nginxinc/nginx-unprivileged:1.31.7-alpine}"
# The entry proxy image is read from the Compose file, so the test always uses the deployed one
PROXY_IMAGE="$(awk '/^  proxy:/ {p=1} p && /image:/ {print $2; exit}' "$(dirname "$0")/../../docker-compose.yml")"
PREFIX="lpz-net-test"
NET="$PREFIX-net"
SUBNET="172.31.250.0/24"
PROXY="$PREFIX-proxy"
PROXY_IP="172.31.250.2"
BACKEND="$PREFIX-backend"
SPA="$PREFIX-spa"
IMAGE="$PREFIX-proxy-image"
ALLOWED_IP="172.31.250.10"
DENIED_IP="172.31.250.20"
WORK="$(mktemp -d "/tmp/$PREFIX.XXXXXX")"
APPLY="infra/self-hosted/network/apply_allowlist.sh"

PASSED=0
FAILED=0

[[ $EUID -ne 0 ]] || { echo "Do not run this test as root." >&2; exit 1; }

cleanup() {
    docker rm -f "$PROXY" "$SPA" "$BACKEND" >/dev/null 2>&1 || true
    docker network rm "$NET" >/dev/null 2>&1 || true
    docker image rm -f "$IMAGE" >/dev/null 2>&1 || true
    rm -rf "$WORK"
}
trap cleanup EXIT

pass() { PASSED=$((PASSED + 1)); echo "  PASS  $1"; }
fail() { FAILED=$((FAILED + 1)); echo "  FAIL  $1" >&2; }

check() {
    local name="$1"
    shift
    if "$@"; then pass "$name"; else fail "$name"; fi
}

# HTTP status seen by a client with the given address.
status_from() {
    local ip="$1" path="$2"
    shift 2
    docker run --rm --network "$NET" --ip "$ip" --entrypoint curl "$BASE_IMAGE" \
        -s -o /dev/null -w '%{http_code}' "$@" "http://$PROXY:8080$path"
}

body_from() {
    local ip="$1" path="$2"
    shift 2
    docker run --rm --network "$NET" --ip "$ip" --entrypoint curl "$BASE_IMAGE" \
        -s "$@" "http://$PROXY:8080$path"
}

expect_status() {
    local expected="$1" ip="$2" path="$3"
    shift 3
    local actual
    actual="$(status_from "$ip" "$path" "$@")"
    [[ "$actual" == "$expected" ]] || { echo "    got HTTP $actual, expected $expected" >&2; return 1; }
}

active_hash() { sha256sum "$WORK/network/allowed-clients.conf" | cut -d ' ' -f 1; }
started_at() { docker inspect -f '{{.State.StartedAt}}' "$PROXY"; }
audit_has() { grep -Eq "$1" "$WORK/audit.log"; }

apply() {
    SYS03_TEST_DIR="$WORK" SYS03_TEST_CONTAINER="$PROXY" "$APPLY" --test "$@"
}

policy() {
    # Policy with the local health-check rule; extra rules come as arguments.
    {
        echo "# SYS03 test policy"
        echo "allow 127.0.0.1;"
        for rule in "$@"; do echo "$rule"; done
        echo "deny all;"
    } > "$WORK/candidate.conf"
}

echo "== Preparing the isolated environment ($WORK)"
mkdir -p "$WORK/network" "$WORK/image"
touch "$WORK/sys03.lock"
: > "$WORK/audit.log"

cp frontend/nginx.conf "$WORK/image/default.conf"
mkdir -p "$WORK/proxy-conf"
cp infra/proxy/nginx/proxy.conf infra/proxy/nginx/spa-security-headers.conf infra/proxy/nginx/start-proxy.sh "$WORK/proxy-conf/"
mkdir -p "$WORK/image/html"
echo '<!doctype html><title>LaPrizza</title>' > "$WORK/image/html/index.html"
cat > "$WORK/image/Dockerfile" <<EOF
FROM $BASE_IMAGE
COPY default.conf /etc/nginx/conf.d/default.conf
COPY html/ /usr/share/nginx/html/
EOF
docker build -q -t "$IMAGE" "$WORK/image" >/dev/null

# Upstream stub answering for the back end; echoes the forwarding headers it receives.
cat > "$WORK/backend.conf" <<'EOF'
server {
    listen 3000;
    default_type application/json;
    location / {
        return 200 '{"path":"$request_uri","realIp":"$http_x_real_ip","forwardedFor":"$http_x_forwarded_for"}';
    }
}
EOF

# Initial policy: only the approved client (plus the local health check).
printf 'allow 127.0.0.1;\nallow %s;\ndeny all;\n' "$ALLOWED_IP" > "$WORK/network/allowed-clients.conf"
chmod 755 "$WORK" "$WORK/network" "$WORK/proxy-conf"
chmod 644 "$WORK/network/allowed-clients.conf" "$WORK/backend.conf" "$WORK/proxy-conf/"*

docker network create --subnet "$SUBNET" "$NET" >/dev/null
docker run -d --name "$BACKEND" --network "$NET" --ip 172.31.250.3 --network-alias backend \
    -v "$WORK/backend.conf:/etc/nginx/conf.d/default.conf:ro,z" "$BASE_IMAGE" >/dev/null
docker run -d --name "$SPA" --network "$NET" --ip 172.31.250.4 --network-alias frontend "$IMAGE" >/dev/null
docker run -d --name "$PROXY" --network "$NET" --ip "$PROXY_IP" \
    -v "$WORK/proxy-conf:/etc/nginx/laprizza:ro,z" -v "$WORK/network:/etc/nginx/network:ro,z" \
    "$PROXY_IMAGE" sh /etc/nginx/laprizza/start-proxy.sh >/dev/null

for _ in $(seq 1 30); do
    [[ "$(status_from "$ALLOWED_IP" /)" == "200" ]] && break
    sleep 1
done

echo "== SYS02 - Institutional network access restriction"
check "T01 approved client reaches the SPA" expect_status 200 "$ALLOWED_IP" /
check "T01 approved client reaches the API through the proxy" expect_status 200 "$ALLOWED_IP" /api/health
check "T03 unapproved client is denied the SPA (403)" expect_status 403 "$DENIED_IP" /
check "T04 unapproved client is denied the API (403)" expect_status 403 "$DENIED_IP" /api/health
check "T04 unapproved client is denied deep links handled by the SPA" expect_status 403 "$DENIED_IP" /management/stock
check "T09 forged X-Forwarded-For with an approved address does not bypass the rule" \
    expect_status 403 "$DENIED_IP" /api/health -H "X-Forwarded-For: $ALLOWED_IP"
check "T09 forged X-Real-IP with an approved address does not bypass the rule" \
    expect_status 403 "$DENIED_IP" / -H "X-Real-IP: $ALLOWED_IP" -H "Forwarded: for=$ALLOWED_IP"

forwarded="$(body_from "$ALLOWED_IP" /api/health -H 'X-Real-IP: 10.8.0.99')"
check "T09 the proxy sends the real client address to the back end (X-Real-IP not spoofable)" \
    grep -q "\"realIp\":\"$ALLOWED_IP\"" <<<"$forwarded"

sleep 1
logs="$(docker logs "$PROXY" 2>&1)"
check "T08 denial logged with the source address" \
    grep -q "access forbidden by rule, client: $DENIED_IP" <<<"$logs"
check "T08 denial log identifies the requested path" \
    grep -q "access forbidden by rule, client: $DENIED_IP.*request: \"GET /api/health" <<<"$logs"
check "T08 access log records the 403 with address and timestamp" \
    grep -Eq "^$DENIED_IP - - \[[^]]+\] \"GET / HTTP/1.1\" 403" <<<"$logs"

check "T10 repository Nginx configuration is valid with the repository allowlist" \
    docker run --rm --network none --add-host frontend:127.0.0.1 --entrypoint nginx \
        -v "$REPO/infra/proxy/nginx:/etc/nginx/laprizza:ro,z" \
        -v "$REPO/frontend/network/allowed-clients.conf:/etc/nginx/network/allowed-clients.conf:ro,z" \
        "$PROXY_IMAGE" -t -q -c /etc/nginx/laprizza/proxy.conf
check "T10 repository allowlist passes the SYS03 validator" \
    python3 infra/self-hosted/network/validate_allowlist.py frontend/network/allowed-clients.conf
check "T10 the published proxy server includes the allowlist before serving any location" \
    awk '/listen 8080;/ {srv=NR} srv && /include \/etc\/nginx\/network\/allowed-clients.conf;/ && !inc {inc=NR} srv && /location / && !loc {loc=NR} END {exit !(srv && inc && inc < loc)}' infra/proxy/nginx/proxy.conf

echo "== SYS03 - Configurable allowed endpoints (apply_allowlist.sh --test)"
start="$(started_at)"

policy "allow $ALLOWED_IP;" "allow $DENIED_IP;"
check "S1 a valid policy is applied" apply "$WORK/candidate.conf"
sleep 1
check "S1 the new client is allowed without restarting the proxy" expect_status 200 "$DENIED_IP" /
check "S1 the proxy container was not restarted" test "$(started_at)" == "$start"
check "S1 the change is audited with actor, time and hashes" \
    audit_has "^[0-9T:-]+Z actor=$(id -un) status=APPLIED detail=.*old=[0-9a-f]{64}.*new=[0-9a-f]{64}"

before="$(active_hash)"
printf 'allow 127.0.0.1;\nallow 999.1.1.1;\ndeny all;\n' > "$WORK/candidate.conf"
check "S2 an invalid address is rejected" bash -c "! SYS03_TEST_DIR='$WORK' SYS03_TEST_CONTAINER='$PROXY' '$APPLY' --test '$WORK/candidate.conf' 2>/dev/null"
check "S2 the last valid policy stays active (file unchanged)" test "$(active_hash)" == "$before"
check "S2 the last valid policy stays active (behaviour unchanged)" expect_status 200 "$DENIED_IP" /
check "S2 the rejection is logged" audit_has "status=REJECTED detail=Invalid\\\\ allowlist"

printf 'allow %s;\ndeny all;\n' "$ALLOWED_IP" > "$WORK/candidate.conf"
check "S3 a policy without the local health-check rule is rejected" bash -c "! SYS03_TEST_DIR='$WORK' SYS03_TEST_CONTAINER='$PROXY' '$APPLY' --test '$WORK/candidate.conf' 2>/dev/null"
check "S3 policy unchanged" test "$(active_hash)" == "$before"

printf 'allow 127.0.0.1;\nallow %s;\ninclude /etc/passwd;\ndeny all;\n' "$ALLOWED_IP" > "$WORK/candidate.conf"
check "S4 an unsupported directive (include) is rejected" bash -c "! SYS03_TEST_DIR='$WORK' SYS03_TEST_CONTAINER='$PROXY' '$APPLY' --test '$WORK/candidate.conf' 2>/dev/null"

ln -sf "$WORK/network/allowed-clients.conf" "$WORK/link.conf"
check "S5 a symbolic link as candidate is rejected" bash -c "! SYS03_TEST_DIR='$WORK' SYS03_TEST_CONTAINER='$PROXY' '$APPLY' --test '$WORK/link.conf' 2>/dev/null"

cp "$WORK/network/allowed-clients.conf" "$WORK/candidate.conf"
check "S6 an identical policy is reported as unchanged" bash -c "SYS03_TEST_DIR='$WORK' SYS03_TEST_CONTAINER='$PROXY' '$APPLY' --test '$WORK/candidate.conf' | grep -q UNCHANGED"
check "S6 the unchanged attempt is audited" audit_has "status=UNCHANGED"

policy "allow $ALLOWED_IP;"
check "S7 a failed reload is reported" bash -c "! SYS03_TEST_FAIL_RELOAD=1 SYS03_TEST_DIR='$WORK' SYS03_TEST_CONTAINER='$PROXY' '$APPLY' --test '$WORK/candidate.conf' 2>/dev/null"
check "S7 the previous policy is restored after the failed reload" test "$(active_hash)" == "$before"
sleep 1
check "S7 the restored policy is the one in force" expect_status 200 "$DENIED_IP" /
check "S7 the rollback is audited" audit_has "status=ROLLBACK"

policy "allow $ALLOWED_IP;"
check "S8 a restrictive policy is applied" apply "$WORK/candidate.conf"
sleep 1
check "S8 the removed client is denied again" expect_status 403 "$DENIED_IP" /
check "S8 the remaining client is still allowed" expect_status 200 "$ALLOWED_IP" /

check "S9 the production mode refuses users that are not root (only administrators change the policy)" \
    bash -c "'$APPLY' '$WORK/candidate.conf' 2>&1 | grep -q 'root required'"
check "S9 the test mode cannot run as the installed administrative command" \
    grep -q 'test mode unavailable in installed command' "$APPLY"

echo
echo "Passed: $PASSED  Failed: $FAILED"
[[ "$FAILED" -eq 0 ]]
