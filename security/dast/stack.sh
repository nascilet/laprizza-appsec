#!/usr/bin/env bash
# Starts or stops the throw-away LaPrizza stack scanned by OWASP ZAP.
# It runs as its own Compose project (laprizza-dast) with its own images and
# database volume, so it never touches another LaPrizza stack on the machine.
#   security/dast/stack.sh up     build, start and wait until every service is healthy
#   security/dast/stack.sh down   stop it and delete its database volume
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
COMPOSE=(docker compose -f "$ROOT/infra/docker-compose.yml" -p laprizza-dast)

case "${1:-}" in
	up)
		[ -f "$ROOT/infra/.env" ] || "$ROOT/security/dast/make-env.sh"
		"${COMPOSE[@]}" up -d --build --wait --wait-timeout 300
		curl -fsS --retry 10 --retry-delay 3 --retry-all-errors "${TARGET:-http://127.0.0.1:8080}/api/health" > /dev/null
		echo "stack: ready at ${TARGET:-http://127.0.0.1:8080}"
		;;
	down)
		"${COMPOSE[@]}" down --volumes --remove-orphans
		;;
	*)
		echo "usage: $0 up|down" >&2
		exit 2
		;;
esac
