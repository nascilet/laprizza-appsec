#!/usr/bin/env bash
# SYS13 - Tests laprizza-cloud-backup.sh with controlled inputs, without app-server or Azure.
# rclone, docker and logger are replaced by stubs; the Azure container is a local folder.
#
#   infra/self-hosted/backup/test_cloud_backup.sh

set -uo pipefail

SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/laprizza-cloud-backup.sh"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT

mkdir -p "$T/bin" "$T/remote/backups" "$T/local"
echo "test-passphrase" > "$T/passphrase"
echo "sp=racwl&sig=TESTSIGNATURE" > "$T/azure-sas"
FILE="laprizza_$(date +%Y%m%d).gz.enc"
REMOTE="$T/remote/backups"

# rclone <options...> <op> [src] <az:container/file>: "Azure" is a local folder.
# UPLOAD_FAIL=1 refuses uploads; CORRUPT=1 damages the uploaded copy.
cat > "$T/bin/rclone" <<EOF
#!/usr/bin/env bash
# drop the values of the options that take one
clean=(); skip=0
for a in "\$@"; do
  if [ \$skip = 1 ]; then skip=0; continue; fi
  case "\$a" in --retries|--low-level-retries|--contimeout|--timeout) skip=1; continue ;; --*) continue ;; esac
  clean+=("\$a")
done
op="\${clean[0]}"; target="$T/remote/backups/\$(basename "\${clean[-1]}")"
[ -n "\${RCLONE_CONFIG_AZ_SAS_URL:-}" ] || { echo "no SAS" >&2; exit 1; }
case "\$op" in
  cat)    [ -f "\$target" ] && cat "\$target" ;;
  lsf)    [ -f "\$target" ] && basename "\$target"; exit 0 ;;
  rcat)   cat > "\$target" ;;
  copyto) [ -n "\${UPLOAD_FAIL:-}" ] && { echo "403 AuthorizationFailure" >&2; exit 1; }
          cp "\${clean[1]}" "\$target"
          [ -n "\${CORRUPT:-}" ] && echo x >> "\$target"; exit 0 ;;
  *)      exit 2 ;;
esac
EOF
# docker exec ... mongodump: a small gzip "dump"; DUMP_FAIL=1 makes it fail
cat > "$T/bin/docker" <<'EOF'
#!/usr/bin/env bash
[ -n "${DUMP_FAIL:-}" ] && exit 1
echo "dump of laprizza" | gzip
EOF
cat > "$T/bin/logger" <<EOF
#!/usr/bin/env bash
shift 4; echo "\$*" >> "$T/log"
EOF
# laprizza-alert (SYS15): records each call
printf '#!/usr/bin/env bash\necho "$*" >> "%s/alerts"\n' "$T" > "$T/bin/alert"
chmod +x "$T/bin/"*

run() {
    : > "$T/log"; : > "$T/alerts"
    env PATH="$T/bin:$PATH" BACKUP_DIR="$T/local" PASSPHRASE_FILE="$T/passphrase" \
        AZURE_SAS_FILE="$T/azure-sas" ALERT_CMD="$T/bin/alert" "$@" bash "$SCRIPT" >/dev/null 2>&1
}

pass=0; failed=0
check() {  # $1 = description, rest = test command
    local name="$1"; shift
    if "$@"; then echo "PASS  $name"; pass=$((pass + 1)); else echo "FAIL  $name"; failed=$((failed + 1)); fi
}
logged() { grep -q "$1" "$T/log"; }
no_plaintext() { [ -z "$(find "$T/local" -name '*.gz' -print -quit)" ]; }
no_local_copy() { [ -z "$(find "$T/local" -name '*.gz.enc' -print -quit)" ]; }

# 1. Successful run: copy in "Azure", validated, same SHA-256 on both sides
run
check "success: END SUCCESS logged with run id"  logged "run=.* db=laprizza END SUCCESS $FILE validated"
check "success: copy and .sha256 in Azure"       test -f "$REMOTE/$FILE" -a -f "$REMOTE/$FILE.sha256"
check "success: .sha256 matches the copy"        test "$(cat "$REMOTE/$FILE.sha256")" = "$(sha256sum < "$REMOTE/$FILE" | cut -d' ' -f1)"
check "success: no unencrypted dump left"        no_plaintext
check "success: no encrypted copy left locally"  no_local_copy
check "success: backup-cloud alert cleared"      grep -q "^clear backup-cloud " "$T/alerts"

# 2. Same-day rerun: the validated copy is kept unchanged
before="$(sha256sum < "$REMOTE/$FILE")"
run
check "rerun: END SKIPPED"                       logged "END SKIPPED $FILE already validated"
check "rerun: validated copy unchanged"          test "$before" = "$(sha256sum < "$REMOTE/$FILE")"
check "rerun: alerts untouched"                  test ! -s "$T/alerts"

# 3. A copy that was never validated is replaced, and that is logged
rm "$REMOTE/$FILE.sha256"; echo "partial" > "$REMOTE/$FILE"
run
check "unvalidated: replacement logged"          logged "REPLACING $FILE"
check "unvalidated: replaced and validated"      logged "END SUCCESS"

# 4. mongodump fails: END FAILED, nothing new in Azure, no plaintext left
rm "$REMOTE/$FILE" "$REMOTE/$FILE.sha256"
run DUMP_FAIL=1
check "dump failure: END FAILED mongodump"       logged "END FAILED $FILE: mongodump error"
check "dump failure: nothing in Azure"           test ! -e "$REMOTE/$FILE"
check "dump failure: no unencrypted dump left"   no_plaintext
check "dump failure: backup-cloud alert raised"  grep -q "^raise backup-cloud .* mongodump error" "$T/alerts"

# 5. Wrong passphrase file: encryption fails and is reported (it used to be ignored)
mv "$T/passphrase" "$T/passphrase.bak"
run
check "encryption failure: END FAILED"           logged "END FAILED $FILE: encryption error"
check "encryption failure: no SUCCESS"           bash -c "! grep -q 'END SUCCESS' '$T/log'"
mv "$T/passphrase.bak" "$T/passphrase"

# 6. Upload refused (for example, an expired token)
run UPLOAD_FAIL=1
check "upload failure: END FAILED"               logged "END FAILED $FILE: upload to azure://.* failed"

# 7. Copy damaged in transit: detected by the SHA-256, never marked as validated
run CORRUPT=1
check "damaged copy: END FAILED differs"         logged "END FAILED $FILE: the copy in azure://.* differs"
check "damaged copy: not marked as validated"    test ! -e "$REMOTE/$FILE.sha256"

# 8. Another run holds the lock
exec 8>"$T/local/.lock"; flock -n 8
run
check "concurrent run: refused"                  logged "END FAILED $FILE: another run is in progress"
exec 8>&-

# 9. Missing token: refused before touching the database
mv "$T/azure-sas" "$T/azure-sas.bak"
run
check "missing token: END FAILED"                logged "END FAILED $FILE: cannot read the Azure SAS token"
mv "$T/azure-sas.bak" "$T/azure-sas"

# 10. Logs never contain the passphrase or the SAS signature
check "logs without secrets"                     bash -c "! grep -rqE 'test-passphrase|TESTSIGNATURE' '$T/log'"

echo
echo "$pass passed, $failed failed"
[ "$failed" -eq 0 ]
