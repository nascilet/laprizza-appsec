#!/usr/bin/env bash
# SYS12 - Tests of the replicated SPA with controlled inputs.
#
# Runs, on a private Docker network: the entry proxy as in Compose (its fixed image with the
# repository infra/proxy/nginx mounted), SPA replicas sharing the name "frontend" (a throw-away
# copy of the frontend image with the repository nginx.conf and the health check of the Compose
# file), a back-end stub and a client that sends requests continuously.
# Checks distribution, SPA routes, /api and the authentication callback through the proxy,
# failover without failed requests (stopped, hung and killed replica), recovery, the replica
# that restarts itself when it stops answering, the behaviour when both replicas are down, and
# the replacement of the replicas done by a deployment (SYS01) under load.
# Everything uses its own names (lpz-sys12-test-*) and is removed at the end. Requires Docker.
set -Eeuo pipefail

cd "$(dirname "$0")/../.."
BASE_IMAGE="${SYS12_TEST_BASE_IMAGE:-nginxinc/nginx-unprivileged:1.31.7-alpine}"
P=lpz-sys12-test
NET=$P-net IMAGE=$P-image PROXY=$P-proxy SPA1=$P-spa1 SPA2=$P-spa2 SPA3=$P-spa3 SPA4=$P-spa4
BACKEND=$P-backend CLIENT=$P-client
COMPOSE_FILE=infra/docker-compose.yml
# The proxy image and the replica health check are read from the Compose file
PROXY_IMAGE=$(awk '/^  proxy:/ {p=1} p && /image:/ {print $2; exit}' "$COMPOSE_FILE")
HEALTH_CMD=$(awk '/^  frontend:/ {f=1} f && /CMD-SHELL/ {sub(/^ *test: */, ""); print; exit}' "$COMPOSE_FILE" |
    python3 -c 'import json, sys; print(json.load(sys.stdin)[1].replace("$$", "$"))')
WORK=$(mktemp -d "/tmp/$P.XXXXXX")
PASSED=0 FAILED=0

cleanup() {
    docker rm -f "$PROXY" "$SPA1" "$SPA2" "$SPA3" "$SPA4" "$BACKEND" "$CLIENT" >/dev/null 2>&1 || true
    docker network rm "$NET" >/dev/null 2>&1 || true
    docker image rm -f "$IMAGE" >/dev/null 2>&1 || true
    rm -rf "$WORK"
}
trap cleanup EXIT
check() { local name=$1; shift; if "$@" >/dev/null 2>&1; then PASSED=$((PASSED + 1)); echo "  PASS  $name"; else FAILED=$((FAILED + 1)); echo "  FAIL  $name"; fi; }

# The client always connects from an approved address of the allowlist used here
curl_proxy() { docker run --rm --network "$NET" --entrypoint curl "$BASE_IMAGE" -s "$@"; }
status() { curl_proxy -o /dev/null -w '%{http_code}' "http://$PROXY:8080$1"; }
proxy_log() { docker logs "$PROXY" 2>/dev/null | grep -E '^[0-9.]+ - - '; }
upstreams_since() { proxy_log | tail -n +"$1" | grep -o 'upstream=[0-9.:]*' | sort | uniq -c; }
ip_of() { docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$1"; }

start_replica() { # <name> [docker run options]
    local name=$1; shift
    docker run -d --name "$name" --network "$NET" --network-alias frontend "$@" \
        --health-cmd "$HEALTH_CMD" --health-interval 2s --health-timeout 10s --health-retries 3 "$IMAGE" >/dev/null
}
reload_proxy() { docker exec "$PROXY" sh -c 'kill -HUP "$(cat /tmp/nginx.pid)"'; sleep 2; }
wait_healthy() { for _ in $(seq 1 30); do [ "$(docker inspect -f '{{.State.Health.Status}}' "$1")" = healthy ] && return 0; sleep 1; done; return 1; }
summary() { # "<ok>/<total> ...; max <s>" from the client results
    TOTAL=$(wc -l <<<"$1"); OK=$(grep -c '^200 ' <<<"$1" || true)
    MAX=$(awk '{ if ($2 > m) m = $2 } END { printf "%.3f", m }' <<<"$1")
}

# Continuous client: one request every 0.1 s; prints "<status> <seconds>" per request
start_client() {
    docker run -d --name "$CLIENT" --network "$NET" --entrypoint sh "$BASE_IMAGE" -c \
        "for i in \$(seq 1 $1); do curl -s -o /dev/null -w '%{http_code} %{time_total}\n' --max-time 5 http://$PROXY:8080/; sleep 0.1; done" >/dev/null
}
client_results() { docker wait "$CLIENT" >/dev/null; docker logs "$CLIENT"; docker rm -f "$CLIENT" >/dev/null; }

echo "== Preparing the isolated environment"
mkdir -p "$WORK/image/html" "$WORK/network" "$WORK/proxy-conf"
cp frontend/nginx.conf "$WORK/image/default.conf"
cp infra/proxy/nginx/proxy.conf infra/proxy/nginx/spa-security-headers.conf infra/proxy/nginx/start-proxy.sh "$WORK/proxy-conf/"
echo '<!doctype html><title>LaPrizza</title><app-root></app-root>' > "$WORK/image/html/index.html"
cat > "$WORK/image/Dockerfile" <<EOF
FROM $BASE_IMAGE
COPY default.conf /etc/nginx/conf.d/default.conf
COPY html/ /usr/share/nginx/html/
EOF
docker build -q -t "$IMAGE" "$WORK/image" >/dev/null
printf 'allow 127.0.0.1;\nallow 172.16.0.0/12;\ndeny all;\n' > "$WORK/network/allowed-clients.conf"
# Back-end stub: echoes what it receives, so the forwarding can be checked
cat > "$WORK/backend.conf" <<'EOF'
server {
    listen 3000;
    default_type application/json;
    location / {
        return 200 '{"uri":"$request_uri","host":"$host","proto":"$http_x_forwarded_proto","realIp":"$http_x_real_ip"}';
    }
}
EOF
chmod 755 "$WORK" "$WORK/network" "$WORK/proxy-conf"
chmod 644 "$WORK/network/allowed-clients.conf" "$WORK/backend.conf" "$WORK/proxy-conf/"*

docker network create --subnet 172.31.212.0/24 "$NET" >/dev/null
docker run -d --name "$BACKEND" --network "$NET" --network-alias backend \
    -v "$WORK/backend.conf:/etc/nginx/conf.d/default.conf:ro,z" "$BASE_IMAGE" >/dev/null
start_replica "$SPA1"; start_replica "$SPA2"
docker run -d --name "$PROXY" --network "$NET" \
    -v "$WORK/proxy-conf:/etc/nginx/laprizza:ro,z" -v "$WORK/network:/etc/nginx/network:ro,z" \
    "$PROXY_IMAGE" sh /etc/nginx/laprizza/start-proxy.sh >/dev/null
for _ in $(seq 1 30); do [ "$(status /)" = 200 ] && break; sleep 1; done
IP1=$(ip_of "$SPA1") IP2=$(ip_of "$SPA2")
echo "   replicas: $SPA1=$IP1  $SPA2=$IP2"

echo "== Distribution, routes, API and authentication callback through the proxy"
FROM=$(( $(proxy_log | wc -l) + 1 ))
for _ in $(seq 1 20); do status / >/dev/null; done
DIST=$(upstreams_since "$FROM"); echo "$DIST" | sed 's/^/   /'
check "20 requests are spread over both replicas" bash -c "grep -q '$IP1:8080' <<<'$DIST' && grep -q '$IP2:8080' <<<'$DIST'"
check "SPA root answered with index.html"            bash -c "[ \"\$(docker run --rm --network $NET --entrypoint curl $BASE_IMAGE -s http://$PROXY:8080/)\" = '$(cat "$WORK/image/html/index.html")' ]"
check "SPA deep link /order/create answered (200)"   test "$(status /order/create)" = 200
check "SPA deep link /account answered (200)"        test "$(status /account)" = 200
API=$(curl_proxy -H 'Host: vs713.dei.isep.ipp.pt' "http://$PROXY:8080/api/health")
check "/api goes to the back end, not to a replica"  grep -q '"uri":"/api/health"' <<<"$API"
check "/api keeps the Host and forwarding headers"   bash -c "grep -q '\"host\":\"vs713.dei.isep.ipp.pt\"' <<<'$API' && grep -q '\"proto\":\"http\"' <<<'$API'"
CB=$(curl_proxy "http://$PROXY:8080/api/auth/google/callback?state=s123&code=c456")
check "authentication callback reaches the back end with its query" grep -q '"uri":"/api/auth/google/callback?state=s123&code=c456"' <<<"$CB"
check "GDP01: the callback query is not written to the proxy log" bash -c "! docker logs $PROXY 2>&1 | grep -q 'code=c456'"

echo "== Failover: a replica is stopped while requests keep arriving"
FROM=$(( $(proxy_log | wc -l) + 1 ))
start_client 100
sleep 3; docker stop -t 1 "$SPA1" >/dev/null; echo "   $SPA1 stopped"
R=$(client_results)
TOTAL=$(wc -l <<<"$R"); OK=$(grep -c '^200 ' <<<"$R" || true)
MAX=$(awk '{ if ($2 > m) m = $2 } END { printf "%.3f", m }' <<<"$R"); AVG=$(awk '{ s += $2 } END { printf "%.3f", s / NR }' <<<"$R")
echo "   $OK/$TOTAL requests answered with 200; response time average ${AVG}s, max ${MAX}s"
echo "$(upstreams_since "$FROM")" | sed 's/^/   /'
check "no request failed while a replica was stopped" test "$OK" -eq "$TOTAL"
# A retried request is logged with both addresses ("upstream=A, B"); the last one answered it
check "after the stop, every request was answered by the running replica" \
    bash -c "[ \"\$(proxy_log | tail -n 30 | grep -o 'upstream=[0-9.:, ]*' | grep -c '$IP1:8080 *\$')\" -eq 0 ]"
check "response time stays below 1 s (one retry after 0.5 s at most)"                  awk -v m="$MAX" 'BEGIN { exit !(m < 1) }'

echo "== Recovery: the replica is started again"
docker start "$SPA1" >/dev/null; IP1=$(ip_of "$SPA1"); echo "   $SPA1 started ($IP1)"
sleep 8
FROM=$(( $(proxy_log | wc -l) + 1 ))
for _ in $(seq 1 20); do status / >/dev/null; done
DIST=$(upstreams_since "$FROM"); echo "$DIST" | sed 's/^/   /'
check "the recovered replica receives requests again" grep -q "$IP1:8080" <<<"$DIST"

echo "== Hung replica: a replica is frozen and accepts connections without answering"
start_client 60
sleep 2; docker pause "$SPA1" >/dev/null; echo "   $SPA1 frozen"
R=$(client_results); TOTAL=$(wc -l <<<"$R"); OK=$(grep -c '^200 ' <<<"$R" || true)
MAX=$(awk '{ if ($2 > m) m = $2 } END { printf "%.3f", m }' <<<"$R")
SLOW=$(awk '$2 >= 1' <<<"$R" | wc -l)
echo "   $OK/$TOTAL requests answered with 200; $SLOW waited for the frozen replica, max ${MAX}s"
check "no request failed while a replica was hung" test "$OK" -eq "$TOTAL"
check "a request that meets the hung replica is answered by the other one within 4 s" awk -v m="$MAX" 'BEGIN { exit !(m < 4) }'
docker unpause "$SPA1" >/dev/null; echo "   $SPA1 unfrozen"
sleep 12

echo "== Abrupt failure: a replica is killed"
start_client 50
sleep 2; docker kill "$SPA2" >/dev/null; echo "   $SPA2 killed"
R=$(client_results); TOTAL=$(wc -l <<<"$R"); OK=$(grep -c '^200 ' <<<"$R" || true)
echo "   $OK/$TOTAL requests answered with 200"
check "no request failed when a replica was killed" test "$OK" -eq "$TOTAL"

echo "== Not covered: both replicas down"
docker stop -t 1 "$SPA1" >/dev/null
sleep 6
check "with no replica, the SPA answers a gateway error (outside what replication covers)" bash -c "[[ \"\$(docker run --rm --network $NET --entrypoint curl $BASE_IMAGE -s -o /dev/null -w '%{http_code}' http://$PROXY:8080/)\" =~ ^50[24]\$ ]]"
check "with no replica, /api still reaches the back end"                       test "$(status /api/health)" = 200
docker start "$SPA1" "$SPA2" >/dev/null
# Both replicas failed, so they are tried again once their 10 s out of the group have passed
WAITED=0; until [ "$(status /)" = 200 ] || [ "$WAITED" -ge 20 ]; do sleep 1; WAITED=$((WAITED + 1)); done
echo "   the SPA answered again ${WAITED}s after the replicas were started"
check "after both replicas return, the SPA answers again within 20 s" test "$(status /)" = 200

echo "== A replica is recreated with a new address (outside a deployment)"
docker rm -f "$SPA2" >/dev/null; start_replica "$SPA2" --ip 172.31.212.250; wait_healthy "$SPA2"
echo "   $SPA2 recreated ($(ip_of "$SPA2"))"
sleep 7
FROM=$(( $(proxy_log | wc -l) + 1 ))
for _ in $(seq 1 20); do status / >/dev/null; done
DIST=$(upstreams_since "$FROM"); echo "$DIST" | sed 's/^/   /'
check "the proxy noticed the new address and reloaded" bash -c "docker logs $PROXY 2>&1 | grep -q 'replicas changed'"
check "the recreated replica receives requests" grep -q '172.31.212.250:8080' <<<"$DIST"

echo "== Self-healing: a replica stops answering for good and restarts itself"
wait_healthy "$SPA1"; wait_healthy "$SPA2"
docker update --restart unless-stopped "$SPA1" >/dev/null
start_client 300
sleep 2; docker exec "$SPA1" sh -c 'kill -STOP $(ps -o pid,args | awk "/worker process\$/ && !/awk/ {print \$1}")'; echo "   $SPA1 workers frozen"
R=$(client_results); summary "$R"
RESTARTS=$(docker inspect -f '{{.RestartCount}}' "$SPA1")
echo "   $OK/$TOTAL requests answered with 200, max ${MAX}s; $SPA1 restarted $RESTARTS time(s)"
docker update --restart no "$SPA1" >/dev/null
check "no request failed while the replica was hung and restarting" test "$OK" -eq "$TOTAL"
check "the hung replica restarted itself" test "$RESTARTS" -ge 1
check "the restarted replica is healthy" wait_healthy "$SPA1"
FROM=$(( $(proxy_log | wc -l) + 1 )); sleep 10
for _ in $(seq 1 20); do status / >/dev/null; done
check "the restarted replica receives requests again" grep -q "$(ip_of "$SPA1"):8080" <<<"$(upstreams_since "$FROM")"

echo "== Deployment: the replicas are replaced one set at a time under load (as deploy.sh does)"
start_client 150
sleep 2
start_replica "$SPA3"; start_replica "$SPA4"; wait_healthy "$SPA3"; wait_healthy "$SPA4"; echo "   new replicas healthy"
reload_proxy; echo "   proxy reloaded (old and new replicas)"
docker stop -t 10 "$SPA1" "$SPA2" >/dev/null; echo "   old replicas stopped"
reload_proxy; echo "   proxy reloaded (new replicas only)"
R=$(client_results); summary "$R"
echo "   $OK/$TOTAL requests answered with 200, max ${MAX}s"
check "no request failed while the replicas were replaced" test "$OK" -eq "$TOTAL"
FROM=$(( $(proxy_log | wc -l) + 1 ))
for _ in $(seq 1 20); do status / >/dev/null; done
DIST=$(upstreams_since "$FROM"); echo "$DIST" | sed 's/^/   /'
check "after the replacement only the new replicas answer" bash -c "grep -q '$(ip_of "$SPA3"):8080' <<<'$DIST' && grep -q '$(ip_of "$SPA4"):8080' <<<'$DIST' && [ \$(wc -l <<<'$DIST') -eq 2 ]"

echo
echo "Passed: $PASSED  Failed: $FAILED"
[ "$FAILED" -eq 0 ]
