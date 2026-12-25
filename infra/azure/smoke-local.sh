#!/usr/bin/env bash
# Runs the Azure images on this machine the way Container Apps runs them, before a deploy.
#
#   infra/azure/smoke-local.sh          build, start, check, remove everything
#   KEEP=1 infra/azure/smoke-local.sh   leave the stack running (prints its address)
#   IMAGE_FORMAT='<registry>/laprizza-%s:<tag>' infra/azure/smoke-local.sh
#                                       test images already built (the CI workflow does this
#                                       with the very images it is about to push)
#
# What is the same as on Azure:
#   - the images, built from the same Dockerfiles as deploy.sh;
#   - each app's environment, read from main.bicep (literal values; secrets are random);
#   - app names and ports: every internal app is reached as http://<name> on port 80 through a
#     forwarder that, like the Container Apps ingress, appends the caller to X-Forwarded-For;
#   - the entry proxy receives what the external ingress sends: X-Forwarded-For and
#     X-Forwarded-Proto: https;
#   - MongoDB as a replica set with authentication and the users of atlas.sh (readWrite and
#     read on the laprizza database only).
# Checks: health and SPA through the proxy, security headers, the client address the back end
# records, sign-in, least privilege of both database users, a backup dump with the read-only
# user, and the penetration test (22 cases).
set -Eeuo pipefail
umask 077

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
P=lzsmoke
NET=$P-net
MONGO_IMAGE=${MONGO_IMAGE:-mongo:8.0.40}   # the major version Atlas M0 runs
FORWARDER_IMAGE=nginxinc/nginx-unprivileged:1.31.7-alpine
CLIENT_IP=203.0.113.7   # documentation range (RFC 5737): what the external ingress would report
WORK="$(mktemp -d)"
FAILED=0

cleanup() {
  [[ "${KEEP:-0}" == 1 ]] && return
  docker ps -aq --filter "label=$P" | xargs -r docker rm -f >/dev/null
  docker network rm "$NET" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

log() { printf '\n== %s\n' "$*"; }
check() {  # check <description> <command...>
  local what=$1; shift
  if "$@" >/dev/null 2>&1; then echo "  PASS  $what"; else echo "  FAIL  $what"; FAILED=1; fi
}
fails() { ! "$@"; }
secret() { openssl rand -hex 24; }
run() { docker run -d --label "$P" --network "$NET" "$@" >/dev/null; }
mongosh_admin() { docker exec $P-mongo mongosh --quiet -u root -p "$ROOT_PW" --authenticationDatabase admin --eval "$1"; }

# Literal environment of one container app in main.bicep, as NAME=value lines
bicep_env() {
  awk -v n="  name: '$1'" '$0 == n {f = 1} f && /^}/ {f = 0} f' "$HERE/main.bicep" \
    | sed -nE "s/.*\{ name: '([A-Z_]+)', value: '([^']*)' \}.*/\1=\2/p"
}

image() { if [[ -n "${IMAGE_FORMAT:-}" ]]; then printf "$IMAGE_FORMAT" "$1"; else echo "$P-$1"; fi; }

log "images"
for name in backend frontend planning proxy backup; do
  if [[ -n "${IMAGE_FORMAT:-}" ]]; then docker image inspect "$(image "$name")" -f "  $name {{.Id}}" | cut -c1-30; continue; fi
  case "$name" in
    backend)  context="$ROOT/backend";          dockerfile="$context/Dockerfile" ;;
    frontend) context="$ROOT/frontend";         dockerfile="$context/Dockerfile" ;;
    planning) context="$ROOT/planning-service"; dockerfile="$context/Dockerfile" ;;
    proxy)    context="$ROOT/infra";            dockerfile="$HERE/proxy/Dockerfile" ;;
    backup)   context="$ROOT/infra";            dockerfile="$HERE/backup/Dockerfile" ;;
  esac
  docker build -q -f "$dockerfile" -t "$P-$name" "$context" >/dev/null
  echo "  $name"
done

docker network create "$NET" >/dev/null

log "database ($MONGO_IMAGE, replica set with authentication)"
ROOT_PW=$(secret); APP_PW=$(secret); BACKUP_PW=$(secret)
openssl rand -base64 756 > "$WORK/keyfile"
docker run -d --label "$P" --network "$NET" --name $P-mongo --network-alias mongo \
  -v "$WORK/keyfile:/run/keyfile.src:ro" --entrypoint bash "$MONGO_IMAGE" -c \
  'install -m 400 /run/keyfile.src /tmp/keyfile && exec mongod --replSet rs0 --bind_ip_all --keyFile /tmp/keyfile' >/dev/null
for _ in $(seq 1 30); do docker exec $P-mongo mongosh --quiet --eval 'db.hello().ok' >/dev/null 2>&1 && break; sleep 1; done
# Localhost exception: initiate the replica set and create the first user
docker exec $P-mongo mongosh --quiet --eval "
  rs.initiate({_id: 'rs0', members: [{_id: 0, host: 'mongo:27017'}]});
  while (!db.hello().isWritablePrimary) sleep(200);
  db.getSiblingDB('admin').createUser({user: 'root', pwd: '$ROOT_PW', roles: ['root']});" >/dev/null
mongosh_admin "
  db.getSiblingDB('admin').createUser({user: 'laprizza-app', pwd: '$APP_PW', roles: [{role: 'readWrite', db: 'laprizza'}]});
  db.getSiblingDB('admin').createUser({user: 'laprizza-backup', pwd: '$BACKUP_PW', roles: [{role: 'read', db: 'laprizza'}]});" >/dev/null
# Same shape as the Atlas strings (mongodb+srv adds replicaSet and authSource=admin from DNS)
APP_URI="mongodb://laprizza-app:$APP_PW@mongo:27017/laprizza?replicaSet=rs0&authSource=admin&retryWrites=true&w=majority&appName=laprizza-app"
BACKUP_URI="mongodb://laprizza-backup:$BACKUP_PW@mongo:27017/laprizza?replicaSet=rs0&authSource=admin&retryWrites=true&w=majority&appName=laprizza-backup"

log "applications"
JWT=$(secret); BST=$(secret); PST=$(secret)
{
  bicep_env laprizza-backend
  echo "FRONTEND_URL=https://laprizza.smoke.test"
  echo "SMTP_HOST=smtp.invalid"   # reserved name (RFC 6761): no mail leaves the test
  echo "SMTP_USER=smoke@ethereal.email"
  echo "SMTP_PASS=$(secret)"
  echo "MONGODB_URI=$APP_URI"
  echo "JWT_SECRET=$JWT"
  echo "BACKEND_SERVICE_TOKEN=$BST"
  echo "PLANNING_SERVICE_TOKEN=$PST"
  for role in ADMINISTRATOR MANAGER STAFF CUSTOMER MANAGER_CUSTOMER; do
    echo "BOOTSTRAP_${role}_PASSWORD=Smoke-$(openssl rand -hex 8)"
  done
} > "$WORK/backend.env"
{ bicep_env laprizza-planning; echo "BACKEND_SERVICE_TOKEN=$BST"; echo "PLANNING_SERVICE_TOKEN=$PST"; } > "$WORK/planning.env"
mkdir -m 750 "$WORK/shared"

run --name $P-backend-app --env-file "$WORK/backend.env" -v "$WORK/shared:/app/shared" "$(image backend)"
run --name $P-planning-app --env-file "$WORK/planning.env" "$(image planning)"
run --name $P-frontend-app "$(image frontend)"

# The internal ingress of each app: port 80, appends the caller to X-Forwarded-For
for app in backend:3000 planning:8000 frontend:8080; do
  name=${app%%:*}
  cat > "$WORK/forward-$name.conf" <<EOF
server {
  listen 80;
  location / {
    proxy_pass http://$P-$name-app:${app##*:};
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$http_x_forwarded_proto;
    proxy_read_timeout 120s;
  }
}
EOF
  chmod 644 "$WORK/forward-$name.conf"   # read by the forwarder's unprivileged user
  run --name $P-$name --network-alias laprizza-$name --sysctl net.ipv4.ip_unprivileged_port_start=0 \
    -v "$WORK/forward-$name.conf:/etc/nginx/conf.d/default.conf:ro" $FORWARDER_IMAGE
done
run --name $P-proxy -p 127.0.0.1::8080 "$(image proxy)"
PORT=$(docker port $P-proxy 8080/tcp | head -1 | sed 's/.*://')
BASE="http://127.0.0.1:$PORT"
# A failed request is reported by the check that reads its answer, it does not stop the run
ingress() { curl -sS --max-time 30 -H "X-Forwarded-For: $CLIENT_IP" -H 'X-Forwarded-Proto: https' "$@" || true; }

for _ in $(seq 1 60); do
  curl -fs -o /dev/null "$BASE/api/health" && break
  if [[ -n "$(docker ps -aq --filter "label=$P" --filter status=exited)" ]]; then
    for c in $(docker ps -aq --filter "label=$P" --filter status=exited); do
      echo "  stopped: $(docker inspect -f '{{.Name}}' "$c")"; docker logs --tail 5 "$c" 2>&1 | sed 's/^/    /'
    done
    exit 1
  fi
  sleep 2
done

log "checks ($BASE)"
ingress -o "$WORK/health.json" "$BASE/api/health"
check "health through the proxy" grep -q '"status":"OK"' "$WORK/health.json"
ingress -D "$WORK/spa.h" -o "$WORK/spa.html" "$BASE/"
check "SPA served through the proxy" grep -q '<app-root' "$WORK/spa.html"
check "SPA: Content-Security-Policy" grep -qi '^content-security-policy:' "$WORK/spa.h"
check "SPA: HSTS" grep -qi '^strict-transport-security:' "$WORK/spa.h"
check "SPA: the HTML is revalidated" grep -qi '^cache-control: no-cache' "$WORK/spa.h"
BUNDLE=$(grep -oE 'main-[A-Za-z0-9_-]{8}\.js' "$WORK/spa.html" | head -1)
ingress -D "$WORK/bundle.h" -o /dev/null "$BASE/$BUNDLE"
check "SPA: hashed bundles are immutable" grep -qi '^cache-control: .*immutable' "$WORK/bundle.h"
ingress -D "$WORK/api.h" -o /dev/null "$BASE/api/health"
check "API: HSTS (the back end sees HTTPS)" grep -qi '^strict-transport-security:' "$WORK/api.h"
check "API: no-store" grep -qi '^cache-control: no-store' "$WORK/api.h"

# A failed sign-in is a security event: the address it records must be the client's
ingress -o /dev/null -H 'Content-Type: application/json' \
  -d '{"email":"manager@laprizza.com","password":"wrong-password"}' "$BASE/api/auth/login"
sleep 2
RECORDED=$(mongosh_admin "db.getSiblingDB('laprizza').securityevents.find({}, {ip: 1}).sort({_id: -1}).limit(1).toArray()[0]?.ip" 2>/dev/null | tr -d '\r')
echo "  address recorded by the back end: ${RECORDED:-none} (client: $CLIENT_IP)"
check "back end records the client address" test "$RECORDED" = "$CLIENT_IP"

MANAGER_PW=$(sed -n 's/^BOOTSTRAP_MANAGER_PASSWORD=//p' "$WORK/backend.env")
ingress -D "$WORK/login.h" -o /dev/null -H 'Content-Type: application/json' \
  -d "{\"email\":\"manager@laprizza.com\",\"password\":\"$MANAGER_PW\"}" "$BASE/api/auth/login"
grep -i '^set-cookie: laprizza_session=' "$WORK/login.h" > "$WORK/cookie" || true
check "sign-in sets the session cookie" test -s "$WORK/cookie"
check "session cookie: Secure" grep -qi '; *secure' "$WORK/cookie"
check "session cookie: HttpOnly" grep -qi '; *httponly' "$WORK/cookie"

asuser() { docker exec $P-mongo mongosh --quiet "$1" --eval "$2"; }
check "application user can write its database" asuser "$APP_URI" "db.smoke.insertOne({a: 1}); db.smoke.drop()"
check "application user cannot write another database" fails asuser "$APP_URI" "db.getSiblingDB('other').x.insertOne({a: 1})"
check "application user cannot manage users" fails asuser "$APP_URI" "db.getSiblingDB('admin').getUsers()"
check "backup user can read" asuser "$BACKUP_URI" "db.users.countDocuments()"
check "backup user cannot write" fails asuser "$BACKUP_URI" "db.users.insertOne({a: 1})"

docker run --rm --network "$NET" --entrypoint mongodump "$(image backup)" --quiet --uri "$BACKUP_URI" --db laprizza \
  --archive --gzip > "$WORK/dump.gz" 2> "$WORK/dump.err" || true
check "backup image dumps with the read-only user" gzip -t "$WORK/dump.gz"
check "the dump holds the collections" test "$(stat -c %s "$WORK/dump.gz")" -gt 1000

log "penetration test"
{ grep '^BOOTSTRAP_' "$WORK/backend.env"; } > "$WORK/pentest.env"
if TARGET="$BASE" node "$ROOT/security/pentest/pentest.mjs" "$WORK/pentest.env" "$WORK/pentest.md" > "$WORK/pentest.out" 2>&1; then
  echo "  PASS  $(grep -c PASS "$WORK/pentest.out" || true) cases"
else
  FAILED=1; grep -E "FAIL|Error" "$WORK/pentest.out" | head -20
fi

if [[ "${KEEP:-0}" == 1 ]]; then echo "stack kept at $BASE (work files: $WORK)"; fi
if (( FAILED )); then
  echo; echo "smoke test FAILED"; docker logs --tail 30 $P-backend-app 2>&1 | sed 's/^/  backend | /'
  exit 1
fi
echo; echo "smoke test passed"
