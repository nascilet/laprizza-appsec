#!/usr/bin/env bash
# SYS15 - Tests the backup logging and the administrator alerts with controlled inputs,
# without app-server: docker, rsync, ssh and logger are stubs, and every path is a temporary folder.
#
#   infra/self-hosted/backup/test_backup_alerts.sh

set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT

mkdir -p "$T/bin" "$T/alerts" "$T/backups" "$T/app/network" "$T/srv/shared"
touch "$T/app/.env" "$T/app/deploy.conf" "$T/app/docker-compose.yml" "$T/app/current_version"
echo "test-passphrase" > "$T/passphrase"
REAL_OPENSSL="$(command -v openssl)"

# logger -t <tag> -p <facility.severity> <message>  ->  "<tag> <facility.severity> <message>"
cat > "$T/bin/logger" <<EOF
#!/usr/bin/env bash
echo "\$2 \$4 \$5" >> "$T/syslog"
EOF
# docker exec <container> mongodump|mongosh ...; DUMP_FAIL=1 makes the dump fail
cat > "$T/bin/docker" <<'EOF'
#!/usr/bin/env bash
[ -n "${DUMP_FAIL:-}" ] && exit 1
case "$*" in *mongodump*) echo "dump of laprizza" | gzip ;; *) echo "orders 3" ;; esac
EOF
# rsync and ssh to the off-site host; OFFSITE_FAIL=1 makes the copy fail
printf '#!/usr/bin/env bash\n[ -z "${OFFSITE_FAIL:-}" ]\n' > "$T/bin/rsync"
printf '#!/usr/bin/env bash\nexit 0\n' > "$T/bin/ssh"
# openssl: the real one, except that VALIDATE_FAIL=1 makes the decryption check fail
cat > "$T/bin/openssl" <<EOF
#!/usr/bin/env bash
[ -n "\${VALIDATE_FAIL:-}" ] && [[ " \$* " == *" -d "* ]] && exit 1
exec "$REAL_OPENSSL" "\$@"
EOF
chmod +x "$T/bin/"*

ADMIN_GROUP=$(id -gn)
export PATH="$T/bin:$PATH" ALERT_DIR="$T/alerts" ADMIN_GROUP
ALERT="$HERE/laprizza-alert.sh"

backup() {  # runs the SYS08 backup with controlled inputs
    env ALERT_CMD="$ALERT" MONGO_CONTAINER=test APP_DIR="$T/app" SHARED_PARENT="$T/srv" \
        BACKUP_DIR="$T/backups" PASSPHRASE_FILE="$T/passphrase" "$@" \
        bash "$HERE/laprizza-backup.sh" test >/dev/null 2>&1
}

pass=0; failed=0
check() {  # $1 = description, rest = test command
    local name="$1"; shift
    if "$@"; then echo "PASS  $name"; pass=$((pass + 1)); else echo "FAIL  $name"; failed=$((failed + 1)); fi
}
alert_active() { test -f "$T/alerts/$1.alert"; }
syslog_has() { grep -q -- "$1" "$T/syslog"; }
field() { sed -n "s/^$2=//p" "$T/alerts/$1.alert"; }

# --- 1. The alert command ------------------------------------------------------------------
: > "$T/syslog"
bash "$ALERT" raise backup-hourly RUN1 'hourly backup failed: mongodump error'
check "raise: alert file created"                alert_active backup-hourly
check "raise: file readable by the group only"   test "$(stat -c %a "$T/alerts/backup-hourly.alert")" = 640
check "raise: folder closed to other users"      test "$(stat -c %a "$T/alerts")" = 750
check "raise: logged as crit with the run id"    syslog_has "laprizza-alert local1.crit ALERT RAISED id=backup-hourly run=RUN1"

first="$(field backup-hourly first)"; sleep 1
bash "$ALERT" raise backup-hourly RUN2 'hourly backup failed: mongodump error'
check "repeated failure: count 2, same first time" test "$(field backup-hourly count)/$(field backup-hourly first)" = "2/$first"
check "repeated failure: last run recorded"      test "$(field backup-hourly run)" = RUN2

bash "$ALERT" raise restore-validation R1 'restore validation failed: integrity query'
check "list: shows both alerts"                  bash -c "bash '$ALERT' list | grep -q backup-hourly && bash '$ALERT' list | grep -q restore-validation"

bash "$ALERT" clear backup-hourly RUN3 'validated hourly backup'
check "clear: only that alert is removed"        bash -c "! test -f '$T/alerts/backup-hourly.alert' && test -f '$T/alerts/restore-validation.alert'"
check "clear: logged as notice"                  syslog_has "laprizza-alert local1.notice ALERT CLEARED id=backup-hourly run=RUN3"
check "clear without an alert: no error"         bash "$ALERT" clear backup-cloud RUN4 'validated cloud backup'
check "unknown id: refused"                      bash -c "! bash '$ALERT' raise other X Y 2>/dev/null"

check "clear: time of the validated success kept" test -f "$T/alerts/backup-hourly.ok"
echo $(( $(date -u +%s) - 3 * 3600 )) > "$T/alerts/backup-hourly.ok"
echo $(( $(date -u +%s) - 3 * 3600 )) > "$T/alerts/backup-cloud.ok"
check "no success for 3 h: hourly backup overdue" bash -c "bash '$ALERT' list | grep -q 'backup-hourly  overdue: no validated success since'"
check "no success for 3 h: cloud backup on time" bash -c "! bash '$ALERT' list | grep -q 'backup-cloud  overdue'"
rm -f "$T/alerts/"*.ok

bash "$ALERT" raise backup-cloud R5 'message with $(touch '"$T"'/pwned)'
bash "$ALERT" list >/dev/null
check "list never runs the message text"         test ! -e "$T/pwned"
bash "$ALERT" clear backup-cloud R6 ok

# --- 2. Alert shown at an administrator terminal login ---------------------------------------
PROFILE="$T/laprizza-alerts.sh"
sed "s|/usr/local/sbin/laprizza-alert|bash $ALERT|" "$HERE/laprizza-alerts-profile.sh" > "$PROFILE"
login() {  # $1 = groups of the user, $2 = uid; opens an interactive shell that reads the hook
    printf '#!/usr/bin/env bash\ncase "$1" in -u) echo %s ;; -nG) echo "%s" ;; *) /usr/bin/id "$@" ;; esac\n' "$2" "$1" > "$T/bin/id"
    chmod +x "$T/bin/id"
    bash --norc --noprofile -i -c ". '$PROFILE'" 2>/dev/null
}
check "admin login with an alert: shown"         bash -c "$(declare -f login); T='$T' PROFILE='$PROFILE' login 'leticia laprizza-admin' 1006 | grep -q 'restore-validation'"
check "user outside laprizza-admin: not shown"   bash -c "$(declare -f login); T='$T' PROFILE='$PROFILE'; [ -z \"\$(login 'rita users' 1007)\" ]"
check "root login: shown"                        bash -c "$(declare -f login); T='$T' PROFILE='$PROFILE' login 'root' 0 | grep -q 'active backup alerts'"
check "non-interactive shell: nothing printed"   test -z "$(bash --norc --noprofile -c ". '$PROFILE'" 2>/dev/null)"
bash "$ALERT" clear restore-validation R7 'validated restore'
rm -f "$T/alerts/"*.ok
check "admin login without alerts: nothing"      bash -c "$(declare -f login); T='$T' PROFILE='$PROFILE'; [ -z \"\$(login 'leticia laprizza-admin' 1006)\" ]"
rm -f "$T/bin/id"

# --- 3. SYS08 backup: system log, validation and alerts --------------------------------------
: > "$T/syslog"
backup
check "success: SUCCESS in backups.log"          grep -q " SUCCESS .* (test) " "$T/backups/backups.log"
check "success: system log with severity and ids" syslog_has "laprizza-backup local1.info run=.* db=laprizza SUCCESS"
check "success: off-site copy logged"            syslog_has "laprizza-backup local1.info run=.* OFFSITE_OK"
check "success: no alert"                        test -z "$(ls "$T/alerts"/*.alert 2>/dev/null)"

backup DUMP_FAIL=1
check "dump failure: FAILED logged as err"       syslog_has "laprizza-backup local1.err run=.* FAILED .* database dump error"
check "dump failure: backup-hourly alert"        alert_active backup-hourly
check "dump failure: no partial archive left"    test "$(ls "$T/backups"/*.tar.enc | wc -l)" = 1

bash "$ALERT" raise restore-validation R8 'restore validation failed'
backup VALIDATE_FAIL=1
check "archive not readable: validation failure" syslog_has "FAILED .* the archive cannot be decrypted and read"
check "archive not readable: alert still active" test "$(field backup-hourly count)" = 2

backup
check "next validated backup: alert cleared"     bash -c "! test -f '$T/alerts/backup-hourly.alert'"
check "next validated backup: clear logged"      syslog_has "ALERT CLEARED id=backup-hourly"
check "restore alert independent of backups"     alert_active restore-validation

backup OFFSITE_FAIL=1
check "off-site failure: OFFSITE_FAILED as err"  syslog_has "laprizza-backup local1.err run=.* OFFSITE_FAILED"
check "off-site failure: backup-offsite alert"   alert_active backup-offsite
check "off-site failure: local backup is fine"   bash -c "! test -f '$T/alerts/backup-hourly.alert'"
backup
check "off-site copy again: alert cleared"       bash -c "! test -f '$T/alerts/backup-offsite.alert'"

touch -d '10 days ago' "$T/backups/laprizza-20200101T000000Z.tar.enc"
backup
check "retention: old archive removed"           test ! -e "$T/backups/laprizza-20200101T000000Z.tar.enc"
check "retention: removal logged"                syslog_has "local1.info run=.* RETENTION removed laprizza-20200101T000000Z.tar.enc"

check "logs and alerts without the passphrase"   bash -c "! grep -rq test-passphrase '$T/syslog' '$T/backups/backups.log' '$T/alerts'"

echo
echo "$pass passed, $failed failed"
[ "$failed" -eq 0 ]
