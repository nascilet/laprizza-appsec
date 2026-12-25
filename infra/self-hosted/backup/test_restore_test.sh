#!/bin/bash
# SYS18 - Tests of laprizza-restore-test.sh with controlled inputs. Azure (rclone), Docker, logger,
# the alert command and the erasure script are stubs that record their calls; openssl and jq are
# the real ones. The checks themselves are tested on a real MongoDB by test_restore_checks.sh.
set -uo pipefail
cd "$(dirname "$0")" || exit 1
SCRIPT=$PWD/laprizza-restore-test.sh
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
PASS=0 FAIL=0
check() { local name=$1; shift; if "$@" >/dev/null; then echo "PASS  $name"; PASS=$((PASS + 1)); else echo "FAIL  $name"; FAIL=$((FAIL + 1)); fi; }

mkdir -p "$T/bin" "$T/az"
PASSPHRASE_VALUE="test-passphrase-$$"
SAS_VALUE="sv=2024&sig=SECRET$$"
printf '%s' "$PASSPHRASE_VALUE" > "$T/passphrase"
printf '%s' "$SAS_VALUE" > "$T/sas"
printf '# date\taction\tcollection\tid\n2026-11-22\terase\tcustomers\tCUS-000009\n' > "$T/register"
echo '// checks' > "$T/checks.js"

# rclone: the folder $T/az is the container; options are ignored
cat > "$T/bin/rclone" <<'EOF'
#!/bin/bash
args=(); while [ $# -gt 0 ]; do case $1 in --include) shift 2 ;; --*) [[ $2 =~ ^[0-9]+s?$ ]] && shift; shift ;; *) args+=("$1"); shift ;; esac; done
path() { echo "$AZ/${1#az:laprizza-backups/}"; }
case ${args[0]} in
  lsf) ls -1 "$AZ" ;;
  copyto) cp "$(path "${args[1]}")" "${args[2]}" ;;
  cat) cat "$(path "${args[1]}")" ;;
esac
EOF
# docker: records every call; behaviour driven by RUN_FAIL, RESTORE_FAIL and CHECKS_OUTPUT
cat > "$T/bin/docker" <<'EOF'
#!/bin/bash
echo "$*" >> "$T/docker.log"
case $1 in
  run) [ -z "${RUN_FAIL:-}" ] || exit 1; echo container-id ;;
  exec) case "$*" in
      *ping*) echo 1 ;;
      *"mongod --version"*) echo "db version v7.0.48" ;;
      *mongorestore*) cat > /dev/null; [ -z "${RESTORE_FAIL:-}" ] || exit 1 ;;
      *checks.js*) printf '%s\n' "$CHECKS_OUTPUT" ;;
    esac ;;
esac
exit 0
EOF
printf '#!/bin/bash\necho "$4 $5" >> "$T/syslog"\n' > "$T/bin/logger"
printf '#!/bin/bash\necho "$*" >> "$T/alerts"\n' > "$T/bin/alert"
printf '#!/bin/bash\necho "$ERASURE_REGISTER $*" >> "$T/erasures"\n' > "$T/bin/apply-erasures"
chmod +x "$T/bin/"*
export PATH="$T/bin:$PATH" T AZ="$T/az"

GOOD='{"counts":{"users":7,"products":70},"checks":[{"name":"order numbers are unique","checked":0,"failures":0,"sample":[]},{"name":"erased records are absent","checked":1,"failures":0,"sample":[]}],"passed":true}'
BROKEN='{"counts":{"users":7},"checks":[{"name":"every customer belongs to an existing user","checked":5,"failures":1,"sample":["CUS-000002"]}],"passed":false}'

# An encrypted backup of the given date in "Azure", with or without its validation marker
backup() { # <yyyymmdd> [nomarker|badmarker]
  local f="$T/az/laprizza_$1.gz.enc"
  echo "dump of $1" | gzip | openssl enc -aes-256-cbc -pbkdf2 -iter 100000 -pass file:"$T/passphrase" -out "$f"
  case ${2:-} in
    nomarker) ;;
    badmarker) echo 0000 > "$f.sha256" ;;
    *) sha256sum < "$f" | cut -d' ' -f1 > "$f.sha256" ;;
  esac
}
run() {
  rm -f "$T/docker.log" "$T/syslog" "$T/alerts" "$T/erasures"
  env WORK_DIR="$T/work" EVIDENCE_DIR="$T/evidence" LOCK_FILE="$T/lock" PASSPHRASE_FILE="$T/passphrase" \
    AZURE_SAS_FILE="$T/sas" ERASURE_REGISTER="$T/register" CHECKS_FILE="$T/checks.js" \
    APPLY_ERASURES_CMD="$T/bin/apply-erasures" ALERT_CMD="$T/bin/alert" ADMIN_GROUP="$(id -gn)" \
    CHECKS_OUTPUT="${CHECKS_OUTPUT:-$GOOD}" "$@" bash "$SCRIPT" > "$T/out" 2>&1
}
latest() { ls -1t "$T/evidence"/restore-*.json 2>/dev/null | head -1; }
TODAY=$(date +%Y%m%d)
YESTERDAY=$(date -d yesterday +%Y%m%d)

# 1. Success
backup "$YESTERDAY"
run; RC=$?
E=$(latest)
check "success: exit 0"                               test "$RC" -eq 0
check "success: evidence SUCCESS of the backup"       jq -e --arg f "laprizza_$YESTERDAY.gz.enc" '.result == "SUCCESS" and .backup.file == $f' "$E"
check "success: evidence has sha256, version, counts, checks, duration" \
  jq -e '(.backup.sha256 | length) == 64 and .restoredWith == "db version v7.0.48" and .counts.users == 7 and (.checks | length) == 2 and (.durationSeconds | type) == "number"' "$E"
check "success: evidence mode 640, folder 750"        test "$(stat -c %a "$E") $(stat -c %a "$T/evidence")" = "640 750"
check "success: erasure register re-applied in the temporary container" grep -qx "$T/register laprizza-restore-test" "$T/erasures"
check "success: erasures counted in the evidence"     jq -e '.erasuresReapplied == 1' "$E"
check "success: restore-validation alert cleared"     grep -q "^clear restore-validation .* validated restore of laprizza_$YESTERDAY.gz.enc" "$T/alerts"
check "success: no alert raised"                      bash -c "! grep -q '^raise' '$T/alerts'"
check "success: temporary database without network"   grep -q -- "run -d --rm --name laprizza-restore-test --network none --memory 768m --cpus 1" "$T/docker.log"
check "success: no volume or port published"          bash -c "! grep '^run' '$T/docker.log' | grep -qE -- ' (-v|--volume|-p|--publish) '"
check "success: the live database is never used"      bash -c "! grep -q laprizza-mongodb-1 '$T/docker.log'"
check "success: restore and checks only in the temporary container" \
  bash -c "! grep '^exec' '$T/docker.log' | grep -vq 'laprizza-restore-test'"
check "success: temporary container removed at the end" bash -c "tail -1 '$T/docker.log' | grep -qx 'rm -fv laprizza-restore-test'"
check "success: work folder removed"                  test ! -e "$T/work"
check "success: logs with run and database identifiers" \
  bash -c "grep -c '^local1.info run=[0-9TZ]* db=laprizza ' '$T/syslog' | grep -qx 5"
check "success: END SUCCESS logged as info"           grep -q "^local1.info run=.* END SUCCESS laprizza_$YESTERDAY.gz.enc restored and validated: 2 checks passed, 77 documents" "$T/syslog"
check "secrets: no passphrase or token in logs or evidence" \
  bash -c "! grep -rqe '$PASSPHRASE_VALUE' -e 'SECRET' '$T/syslog' '$T/evidence' '$T/alerts'"

# 2. The newest validated copy is used: a newer copy without marker is skipped
backup "$TODAY" nomarker
run
check "newest validated copy chosen (newer unvalidated copy skipped)" jq -e --arg f "laprizza_$YESTERDAY.gz.enc" '.backup.file == $f' "$(latest)"
rm -f "$T/az/"*

# 3. Failures: each one raises the alert, writes FAILED evidence and removes the temporary resources
expect_failure() { # <name> <reason in the log>
  local rc=$1 name=$2 reason=$3
  check "$name: exit 1"                 test "$rc" -eq 1
  check "$name: logged as err"         grep -q "^local1.err run=.* END FAILED .*$reason" "$T/syslog"
  check "$name: alert raised"           grep -q "^raise restore-validation .*$reason" "$T/alerts"
  check "$name: FAILED evidence"        jq -e --arg r "$reason" '.result == "FAILED" and (.reason | contains($r))' "$(latest)"
  check "$name: resources removed"      test ! -e "$T/work"
}
run; expect_failure $? "no validated copy" "no validated backup"
backup "$(date -d '5 days ago' +%Y%m%d)"
run; expect_failure $? "old copy" "is 5 days old"
rm -f "$T/az/"*; backup "$TODAY" badmarker
run; expect_failure $? "copy differs from marker" "differs from its validation marker"
rm -f "$T/az/"*; backup "$TODAY"
printf 'wrong' > "$T/passphrase.ok"; mv "$T/passphrase" "$T/passphrase.real"; mv "$T/passphrase.ok" "$T/passphrase"
run; expect_failure $? "wrong passphrase" "cannot be decrypted and read"
mv "$T/passphrase.real" "$T/passphrase"
run RUN_FAIL=1; expect_failure $? "database cannot start" "cannot start the temporary database"
run RESTORE_FAIL=1; expect_failure $? "restore error" "mongorestore error"
check "restore error: temporary container removed" bash -c "tail -1 '$T/docker.log' | grep -qx 'rm -fv laprizza-restore-test'"
CHECKS_OUTPUT="$BROKEN" run; expect_failure $? "integrity check fails" "integrity checks failed: every customer belongs to an existing user"
check "integrity check fails: evidence keeps the failing check" jq -e '.checks[0].failures == 1 and .checks[0].sample == ["CUS-000002"]' "$(latest)"
CHECKS_OUTPUT="not json" run; expect_failure $? "checks did not run" "the integrity checks did not run"
run AZURE_SAS_FILE="$T/missing"; expect_failure $? "missing token" "cannot read the Azure SAS token"

# 4. A validated restore after the failures clears the alert
run
check "next validated restore: success and alert cleared" bash -c "jq -e '.result == \"SUCCESS\"' '$(latest)' >/dev/null && grep -q '^clear restore-validation' '$T/alerts'"

# 5. Concurrent run: refused, and the running test's container is not touched
exec 8>"$T/lock"; flock 8
run; RC=$?
check "concurrent run: refused"                  bash -c "[ $RC -eq 1 ] && grep -q 'another restore test is in progress' '$T/syslog'"
check "concurrent run: running container untouched" test ! -e "$T/docker.log"
flock -u 8; exec 8>&-

# 6. Evidence retention: the last 30 runs are kept
for i in $(seq -w 1 35); do touch -d "2026-01-01 00:00:$i" "$T/evidence/restore-old$i.json"; done
run
check "evidence retention: 30 files kept" test "$(ls -1 "$T/evidence" | wc -l)" -eq 30

echo
echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
