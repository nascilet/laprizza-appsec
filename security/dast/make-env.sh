#!/usr/bin/env bash
# Writes a throw-away infra/.env for the DAST stack (local runs and CI), from
# infra/.env.example: every secret and password gets a fresh random value and
# external integrations (SMTP, Google) point to harmless placeholders.
# The file is git-ignored and never leaves the machine or the CI runner.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
EXAMPLE="$ROOT/infra/.env.example"
TARGET="${1:-$ROOT/infra/.env}"

random_hex() { openssl rand -hex 32; }
# Meets the password policy: 12+ characters with upper, lower, digit and symbol.
random_password() { printf 'Dast-%s-9a!' "$(openssl rand -hex 8)"; }

umask 077
: > "$TARGET"

while IFS= read -r line; do
	case "$line" in
		JWT_SECRET=* | BACKEND_SERVICE_TOKEN=* | PLANNING_SERVICE_TOKEN=*)
			echo "${line%%=*}=$(random_hex)" ;;
		*_PASSWORD=*)
			echo "${line%%=*}=$(random_password)" ;;
		SMTP_HOST=*) echo "SMTP_HOST=127.0.0.1" ;;
		SMTP_PORT=*) echo "SMTP_PORT=1025" ;;
		SMTP_USER=*) echo "SMTP_USER=dast" ;;
		SMTP_PASS=*) echo "SMTP_PASS=$(random_hex)" ;;
		GOOGLE_CLIENT_ID=*) echo "GOOGLE_CLIENT_ID=dast.apps.googleusercontent.com" ;;
		GOOGLE_CLIENT_SECRET=*) echo "GOOGLE_CLIENT_SECRET=$(random_hex)" ;;
		*) echo "$line" ;;
	esac
done < "$EXAMPLE" > "$TARGET"

# Isolated from any other LaPrizza stack on the machine: own images and the
# allowlist of the scanner (see security/dast/network).
{
	echo "IMAGE_PREFIX=laprizza-dast"
	echo "SYS02_NETWORK_DIR=../security/dast/network"
} >> "$TARGET"

if grep -q 'replace-with' "$TARGET"; then
	echo "make-env: placeholders left in $TARGET:" >&2
	grep -n 'replace-with' "$TARGET" >&2
	exit 1
fi

echo "make-env: wrote $TARGET"
