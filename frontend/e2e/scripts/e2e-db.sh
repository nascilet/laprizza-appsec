#!/usr/bin/env bash
# Disposable MongoDB for the Playwright E2E tests.
# It never touches the database configured in backend/.env (e.g. Atlas):
# playwright.config.ts starts the back end with MONGODB_URI pointing here.
#
#   ./e2e/scripts/e2e-db.sh up     start (or reuse) the container
#   ./e2e/scripts/e2e-db.sh reset  delete all E2E data and start again
#   ./e2e/scripts/e2e-db.sh down   remove the container

set -euo pipefail

NAME="laprizza-e2e-mongo"
PORT="${E2E_MONGO_PORT:-27018}"

up() {
  if ! grep -qx "$NAME" <<<"$(docker ps -a --format '{{.Names}}')"; then
    docker run -d --name "$NAME" -p "127.0.0.1:${PORT}:27017" \
      mongo:7.0.50 --replSet rs0 --bind_ip_all >/dev/null
  elif ! grep -qx "$NAME" <<<"$(docker ps --format '{{.Names}}')"; then
    docker start "$NAME" >/dev/null
  fi

  # Transactions need a replica set: a single-node one is enough.
  for _ in $(seq 1 30); do
    if docker exec "$NAME" mongosh --quiet --eval \
      "try { rs.status() } catch (e) { rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: 'localhost:27017' }] }) }
       quit(db.hello().isWritablePrimary ? 0 : 1)" >/dev/null 2>&1; then
      echo "E2E MongoDB ready on 127.0.0.1:${PORT}"
      return 0
    fi
    sleep 1
  done

  echo "E2E MongoDB did not become primary in time" >&2
  exit 1
}

down() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  echo "E2E MongoDB removed"
}

case "${1:-up}" in
  up) up ;;
  down) down ;;
  reset) down; up ;;
  *) echo "usage: $0 up|down|reset" >&2; exit 2 ;;
esac
