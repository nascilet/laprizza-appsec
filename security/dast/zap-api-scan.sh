#!/usr/bin/env bash
# Authenticated OWASP ZAP API scan (active) of the LaPrizza back end, driven by its
# OpenAPI contract, against the throw-away stack of security/dast/stack.sh.
#
#   1. signs in as the bootstrap Manager and reads the session cookie and CSRF token
#   2. writes a copy of the contract without logout, which would end the
#      scanner's own session
#   3. runs zap-api-scan.py with both values injected in every request (replacer)
#
# Reports: security/reports/zap/api-scan.{html,json,xml}. Rule actions: zap-rules.tsv, plus
# zap-rules-api.tsv for the alert references that zap_hooks.py splits out.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TARGET="${TARGET:-http://127.0.0.1:8080}"
# Address of the stack as seen by the ZAP container (host network); differs from
# TARGET only when the stack runs in Docker-in-Docker (GitLab).
ZAP_TARGET="${ZAP_TARGET:-$TARGET}"
OUT="$ROOT/security/reports/zap"
# Inside the checkout, not /tmp: when the script runs in a containerised CI agent (Jenkins),
# the Docker daemon resolves bind mounts on the host, where only the workspace has the same path.
WORK="$(mktemp -d "$ROOT/.zap-work.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

env_value() { grep -E "^$1=" "$ROOT/infra/.env" | head -1 | cut -d= -f2-; }

mkdir -p "$OUT"
chmod 777 "$OUT" "$WORK"

# 1. Session of the Manager (cookie jar) and its CSRF token.
curl -fsS -c "$WORK/jar" -H 'Content-Type: application/json' \
	--data "$(printf '{"email":"%s","password":"%s"}' "$(env_value BOOTSTRAP_MANAGER_EMAIL)" "$(env_value BOOTSTRAP_MANAGER_PASSWORD)")" \
	"$TARGET/api/auth/login" > /dev/null
SESSION="$(awk '$6 == "laprizza_session" { print $7 }' "$WORK/jar")"
CSRF="$(curl -fsS -b "$WORK/jar" "$TARGET/api/auth/csrf" | sed -E 's/.*"csrfToken":"([^"]+)".*/\1/')"
[ -n "$SESSION" ] && [ -n "$CSRF" ] || { echo "zap-api-scan: login failed" >&2; exit 1; }

# 2. Contract pointed at the stack's proxy, without logout.
node -e '
	const fs = require("node:fs");
	const YAML = require(process.argv[1]);
	const doc = YAML.parse(fs.readFileSync(process.argv[2], "utf8"));
	doc.servers = [{ url: process.argv[3] + "/api" }];
	delete doc.paths["/auth/logout"];
	fs.writeFileSync(process.argv[4], JSON.stringify(doc));
' "$ROOT/backend/node_modules/yaml" "$ROOT/backend/openapi.yaml" "$ZAP_TARGET" "$WORK/openapi.json"
cat "$ROOT/security/dast/zap-rules.tsv" "$ROOT/security/dast/zap-rules-api.tsv" > "$WORK/zap-rules.tsv"
cp "$ROOT/security/dast/zap_hooks.py" "$WORK/"

# 3. Active scan with the session in every request. Two threads and a 100 ms delay keep
#    the scanner under the proxy's rate limit (20 r/s per client): throttled answers
#    would hide the application's real responses and produce false positives. Each rule
#    gets at most 5 minutes and the whole active scan 45, so the pipeline stays bounded;
#    rules for technologies the stack does not use are disabled in zap-rules.tsv.
set +e
# No __pycache__ from the hook: it would belong to the container's user and, on a runner
# with another uid, make the clean-up of $WORK fail.
docker run --rm --network host -e PYTHONDONTWRITEBYTECODE=1 \
	-v "$WORK":/zap/wrk:rw,Z \
	ghcr.io/zaproxy/zaproxy:2.17.1 zap-api-scan.py \
	-t /zap/wrk/openapi.json -f openapi \
	-c zap-rules.tsv --hook /zap/wrk/zap_hooks.py -J api-scan.json -x api-scan.xml -r api-scan.html -I -T 60 \
	-z "-config scanner.threadPerHost=2 -config scanner.delayInMs=100 \
		-config scanner.maxRuleDurationInMins=5 -config scanner.maxScanDurationInMins=45 \
		-config replacer.full_list(0).description=session \
		-config replacer.full_list(0).enabled=true \
		-config replacer.full_list(0).matchtype=REQ_HEADER \
		-config replacer.full_list(0).matchstr=Cookie \
		-config replacer.full_list(0).replacement=laprizza_session=$SESSION \
		-config replacer.full_list(1).description=csrf \
		-config replacer.full_list(1).enabled=true \
		-config replacer.full_list(1).matchtype=REQ_HEADER \
		-config replacer.full_list(1).matchstr=X-CSRF-Token \
		-config replacer.full_list(1).replacement=$CSRF"
status=$?
set -e

cp "$WORK"/api-scan.* "$OUT"/ 2>/dev/null || true
echo "zap-api-scan: exit $status, reports in $OUT"
exit "$status"
