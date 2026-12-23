#!/usr/bin/env bash
# SYS01 / SYS12 - End-to-end test of deploy.sh with the real Compose file and real images.
#
# Builds the images of the working tree, publishes them to a local registry under made-up
# commit ids, and runs deploy.sh as app-server does (its own directory, deploy.conf and .env):
#
#   1. first install of OLD_COMMIT, the version without the entry proxy (optional)
#   2. transition to the working tree (entry proxy and two replicas)
#   3. a new release while a client sends requests continuously (rolling replacement)
#   4. a release whose replicas never become healthy (automatic rollback, under load)
#
# Back end and planning images are the same in every version; the frontend image and the
# deployment bundle (Compose file and proxy configuration) change. Everything uses its own
# project name (lpz-deploy-test), port and directory and is removed at the end.
# Requires Docker, jq and git. Usage: [OLD_COMMIT=<commit>] infra/self-hosted/deploy/test_deploy.sh
set -Eeuo pipefail

cd "$(dirname "$0")/../../.."
REPO=$(pwd)
P=lpz-deploy-test
REGISTRY=127.0.0.1:5555
PREFIX=$REGISTRY/$P
PORT=18090
WORK=$(mktemp -d "/tmp/$P.XXXXXX")
DEPLOY_DIR=$WORK/laprizza
export COMPOSE_PROJECT_NAME=$P DEPLOY_DIR
OLD_SHA=$(printf 'a%.0s' {1..40}) SHA_B=$(printf 'b%.0s' {1..40})
SHA_C=$(printf 'c%.0s' {1..40}) SHA_BAD=$(printf 'd%.0s' {1..40})
PASSED=0 FAILED=0

cleanup() {
    docker rm -f "$P-client" "$P-registry" >/dev/null 2>&1 || true
    docker compose -p "$P" --project-directory "$DEPLOY_DIR" -f "$DEPLOY_DIR/docker-compose.yml" \
        down -v --remove-orphans >/dev/null 2>&1 || true
    [ -d "$WORK/old" ] && git worktree remove --force "$WORK/old" >/dev/null 2>&1 || true
    docker images --format '{{.Repository}}:{{.Tag}}' | grep -E "^($REGISTRY/$P|$P-)" | xargs -r docker rmi -f >/dev/null 2>&1 || true
    rm -rf "$WORK"
}
trap cleanup EXIT
check() { local name=$1; shift; if "$@" >/dev/null 2>&1; then PASSED=$((PASSED + 1)); echo "  PASS  $name"; else FAILED=$((FAILED + 1)); echo "  FAIL  $name"; fi; }

publish() { # <sha> <frontend image> <infra context>
    docker build -q -t "$PREFIX-infra:$1" "$3" >/dev/null
    docker tag "$P-backend" "$PREFIX-backend:$1"
    docker tag "$P-planning" "$PREFIX-planning-service:$1"
    docker tag "$2" "$PREFIX-frontend:$1"
    local c; for c in infra backend planning-service frontend; do docker push -q "$PREFIX-$c:$1" >/dev/null; done
    # deploy.sh must pull every image from the registry, as on the server
    for c in infra backend planning-service frontend; do docker rmi "$PREFIX-$c:$1" >/dev/null; done
}
deploy() { bash "$DEPLOY_DIR/bin/deploy.sh" "$1" >>"$WORK/deploy.out" 2>&1; }
dc() { docker compose -p "$P" --project-directory "$DEPLOY_DIR" -f "$DEPLOY_DIR/docker-compose.yml" "$@"; }
image_of() { docker inspect -f '{{.Config.Image}}' "$1"; }
running() { docker ps --filter "label=com.docker.compose.project=$P" --filter "label=com.docker.compose.service=$1" -q; }

# Client on the published port, as a user: one request every 0.1 s to / and /api/health in turn
start_client() {
    docker run -d --name "$P-client" --network host --entrypoint sh \
        nginxinc/nginx-unprivileged:1.31.7-alpine -c 'while :; do
            for p in / /api/health; do curl -s -o /dev/null -w "%{http_code} %{time_total} $p\n" --max-time 5 "http://127.0.0.1:$0$p"; sleep 0.1; done
        done' "$PORT" >/dev/null
}
stop_client() {
    docker stop -t 1 "$P-client" >/dev/null; R=$(docker logs "$P-client"); docker rm "$P-client" >/dev/null
    TOTAL=$(grep -c . <<<"$R"); OK=$(grep -c '^200 ' <<<"$R" || true)
    MAX=$(awk '{ if ($2 > m) m = $2 } END { printf "%.3f", m }' <<<"$R")
    echo "   $OK/$TOTAL requests answered with 200, max ${MAX}s"
    grep -v '^200 ' <<<"$R" | awk '{ print $1, $3 }' | sort | uniq -c | sed 's/^/   not 200: /' || true
}

echo "== Building the images"
docker build -q -t "$P-backend" backend >/dev/null
docker build -q -t "$P-planning" planning-service >/dev/null
docker build -q -t "$P-frontend" frontend >/dev/null
# A frontend whose replicas never become healthy
mkdir -p "$WORK/bad"
printf 'server { listen 8080; location / { return 500; } }\n' >"$WORK/bad/default.conf"
printf 'FROM %s\nCOPY default.conf /etc/nginx/conf.d/default.conf\n' "$P-frontend" >"$WORK/bad/Dockerfile"
docker build -q -t "$P-frontend-bad" "$WORK/bad" >/dev/null
if [ -n "${OLD_COMMIT:-}" ]; then
    git worktree add -q --detach "$WORK/old" "$OLD_COMMIT"
    docker build -q -t "$P-frontend-old" "$WORK/old/frontend" >/dev/null
fi

echo "== Local registry and deployment directory"
docker run -d --name "$P-registry" -p "$REGISTRY:5000" registry:2 >/dev/null
sleep 2
[ -n "${OLD_COMMIT:-}" ] && publish "$OLD_SHA" "$P-frontend-old" "$WORK/old/infra"
publish "$SHA_B" "$P-frontend" infra
publish "$SHA_C" "$P-frontend" infra
publish "$SHA_BAD" "$P-frontend-bad" infra
mkdir -p "$DEPLOY_DIR/bin" "$DEPLOY_DIR/network" "$DEPLOY_DIR/shared" "$WORK/backend"
: >"$WORK/backend/.env"   # optional back-end env file next to the deployment, as in the repository
install -m 755 infra/self-hosted/deploy/deploy.sh "$DEPLOY_DIR/bin/deploy.sh"
echo "IMAGE_PREFIX=$PREFIX" >"$DEPLOY_DIR/deploy.conf"
# The variables of infra/.env.example (example values only), with secrets generated for the test
grep -Ev '^(JWT_SECRET|BACKEND_SERVICE_TOKEN|PLANNING_SERVICE_TOKEN|FRONTEND_BIND|SYS02_NETWORK_DIR|SHARED_RESOURCES_PATH)=' \
    infra/.env.example >"$DEPLOY_DIR/.env"
cat >>"$DEPLOY_DIR/.env" <<EOF
JWT_SECRET=$(openssl rand -hex 32)
FRONTEND_BIND=127.0.0.1:$PORT
SYS02_NETWORK_DIR=$DEPLOY_DIR/network
SHARED_RESOURCES_PATH=$DEPLOY_DIR/shared
BACKEND_SERVICE_TOKEN=$(openssl rand -hex 24)
PLANNING_SERVICE_TOKEN=$(openssl rand -hex 24)
EOF
printf 'allow 127.0.0.1;\nallow 172.16.0.0/12;\ndeny all;\n' >"$DEPLOY_DIR/network/allowed-clients.conf"
chmod 755 "$WORK" "$DEPLOY_DIR" "$DEPLOY_DIR/network"; chmod 644 "$DEPLOY_DIR/network/allowed-clients.conf"

if [ -n "${OLD_COMMIT:-}" ]; then
    echo "== 1. First install of the version without the entry proxy ($OLD_COMMIT)"
    check "deploy.sh installs the old version" deploy "$OLD_SHA"
    check "one frontend container publishes the port" test "$(running frontend | wc -l)" -eq 1
    check "the application answers on the published port" curl -fsS -o /dev/null "http://127.0.0.1:$PORT/"

    echo "== 2. Transition to the entry proxy and two replicas"
    start_client
    T0=$(date +%s); check "deploy.sh installs the new version" deploy "$SHA_B"; T1=$(date +%s)
    stop_client
    echo "   the deployment took $((T1 - T0)) s; the requests that failed were sent while the old frontend was replaced by the proxy"
else
    echo "== 2. First install of the working tree"
    check "deploy.sh installs the new version" deploy "$SHA_B"
fi
check "two frontend replicas are running" test "$(running frontend | wc -l)" -eq 2
check "one proxy is running" test "$(running proxy | wc -l)" -eq 1
check "the proxy runs the fixed Nginx image" bash -c "[[ '$(image_of "$(running proxy)")' == nginxinc/nginx-unprivileged:* ]]"
check "the application answers on the published port" curl -fsS -o /dev/null "http://127.0.0.1:$PORT/"
check "the API answers through the proxy" curl -fsS -o /dev/null "http://127.0.0.1:$PORT/api/health"

echo "== 3. New release under load (rolling replacement of the replicas)"
PROXY_BEFORE=$(running proxy); OLD_REPLICAS=$(running frontend | sort | tr '\n' ' ')
start_client
sleep 3
T0=$(date +%s); check "deploy.sh installs the release" deploy "$SHA_C"; T1=$(date +%s)
sleep 3
stop_client
echo "   the deployment took $((T1 - T0)) s"
check "no request to the SPA failed during the deployment" bash -c "! grep -v '^200 ' <<<'$R' | grep -q ' /\$'"
check "the proxy was reloaded, not recreated" test "$(running proxy)" = "$PROXY_BEFORE"
check "two replicas run the new release" bash -c "[ \$(for c in $(running frontend | tr '\n' ' '); do docker inspect -f '{{.Config.Image}}' \$c; done | grep -c ':$SHA_C\$') -eq 2 ]"
check "the old replicas were removed" bash -c "for c in $OLD_REPLICAS; do ! docker inspect \$c >/dev/null 2>&1 || exit 1; done"
check "current_version records the release" grep -qx "$SHA_C" "$DEPLOY_DIR/current_version"

echo "== 4. Release whose replicas never become healthy (rollback under load)"
start_client
sleep 3
check "deploy.sh reports the failed release" bash -c "! WAIT_TIMEOUT=40 bash '$DEPLOY_DIR/bin/deploy.sh' '$SHA_BAD' >>'$WORK/deploy.out' 2>&1"
sleep 3
stop_client
check "no request to the SPA failed during the failed release and the rollback" bash -c "! grep -v '^200 ' <<<'$R' | grep -q ' /\$'"
check "the previous release was restored" bash -c "grep -q 'RESTORED $SHA_C' '$DEPLOY_DIR/releases.log'"
check "current_version still records the previous release" grep -qx "$SHA_C" "$DEPLOY_DIR/current_version"
check "two replicas run the previous release" bash -c "[ \$(for c in $(running frontend | tr '\n' ' '); do docker inspect -f '{{.Config.Image}}' \$c; done | grep -c ':$SHA_C\$') -eq 2 ]"
check "the proxy was not recreated" test "$(running proxy)" = "$PROXY_BEFORE"
check "the deployment marker was removed" test ! -e "$DEPLOY_DIR/proxy/nginx/.deploying"

echo "== deploy.sh log"
sed 's/^/   /' "$DEPLOY_DIR/releases.log" 2>/dev/null || true
[ "$FAILED" -eq 0 ] || { echo "== deploy.sh output"; tail -n 40 "$WORK/deploy.out"; }
echo
echo "Passed: $PASSED  Failed: $FAILED"
[ "$FAILED" -eq 0 ]
