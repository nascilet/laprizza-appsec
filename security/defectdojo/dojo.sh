#!/usr/bin/env bash
# Local DefectDojo, the vulnerability management platform of this repository.
# Runs the official release (Docker Compose of django-DefectDojo) at a fixed
# version, outside this repository's tree.
#
#   security/defectdojo/dojo.sh up         start it (first run: ~5 min) and print the admin password
#   security/defectdojo/dojo.sh token      print the API v2 token of the admin user
#   security/defectdojo/dojo.sh down       stop it (data is kept)
#   security/defectdojo/dojo.sh destroy    stop it and delete its data
#
# Then: python3 security/defectdojo/upload_reports.py --url http://localhost:8081 \
#         --token "$(security/defectdojo/dojo.sh token)" --reports security/reports
set -euo pipefail

VERSION="${DEFECTDOJO_VERSION:-3.6.200}"
DIR="${DEFECTDOJO_DIR:-$HOME/.cache/laprizza-defectdojo/$VERSION}"
PORT="${DEFECTDOJO_PORT:-8081}"
export DD_PORT="$PORT"

compose() { (cd "$DIR" && docker compose -p laprizza-defectdojo "$@"); }

case "${1:-}" in
	up)
		if [ ! -d "$DIR" ]; then
			git clone --quiet --depth 1 --branch "$VERSION" \
				https://github.com/DefectDojo/django-DefectDojo.git "$DIR"
		fi
		compose up -d
		echo "defectdojo: waiting for the initializer (first run takes a few minutes)"
		until grep -q "Admin password:" <<<"$(compose logs initializer 2>/dev/null)"; do sleep 5; done
		until curl -fsS -o /dev/null "http://localhost:$PORT/login"; do sleep 5; done
		echo "defectdojo: ready at http://localhost:$PORT (user admin)"
		compose logs initializer | grep "Admin password:" | tail -1
		;;
	token)
		password="$(compose logs initializer | grep -oE 'Admin password: .*' | tail -1 | cut -d' ' -f3)"
		curl -fsS -X POST "http://localhost:$PORT/api/v2/api-token-auth/" \
			-H 'Content-Type: application/json' \
			--data "$(printf '{"username":"admin","password":"%s"}' "$password")" |
			python3 -c 'import json, sys; print(json.load(sys.stdin)["token"])'
		;;
	down)
		compose down
		;;
	destroy)
		compose down --volumes
		;;
	*)
		echo "usage: $0 up|token|down|destroy" >&2
		exit 2
		;;
esac
