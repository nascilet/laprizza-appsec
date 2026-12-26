#!/usr/bin/env bash
# OWASP ZAP baseline scan (spider + passive rules) of the SPA served by the entry
# proxy of the throw-away stack (security/dast/stack.sh).
# Reports: security/reports/zap/baseline.{html,json,xml}. Rule actions: zap-rules.tsv.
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

mkdir -p "$OUT"
chmod 777 "$WORK"
cp "$ROOT/security/dast/zap-rules.tsv" "$WORK/zap-rules.tsv"

set +e
docker run --rm --network host -v "$WORK":/zap/wrk:rw,Z \
	ghcr.io/zaproxy/zaproxy:2.17.1 zap-baseline.py \
	-t "$ZAP_TARGET" -c zap-rules.tsv -m 3 -I -J baseline.json -x baseline.xml -r baseline.html
status=$?
set -e

cp "$WORK"/baseline.* "$OUT"/ 2>/dev/null || true
echo "zap-baseline: exit $status, reports in $OUT"
exit "$status"
