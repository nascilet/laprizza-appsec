#!/bin/bash
# SYS18 - Automated restore test of the latest validated cloud backup (SYS13)
#
# Downloads the newest copy of Azure that has a validation marker, checks it against the marker,
# restores it into a temporary MongoDB container with no network and no volume (never the live
# database), re-applies the erasure register (SYS08), runs the integrity checks and writes the
# evidence. A failure raises the "restore-validation" alert (SYS15); a validated restore clears it.
set -Eeuo pipefail
umask 077

DB=laprizza
WORK=${WORK_DIR:-/var/tmp/laprizza-restore-test}
EVIDENCE_DIR=${EVIDENCE_DIR:-/var/lib/laprizza/restore-tests}
LOCK=${LOCK_FILE:-/run/lock/laprizza-restore-test.lock}
PASSPHRASE=${PASSPHRASE_FILE:-/root/.laprizza-backup/passphrase}
SAS_FILE=${AZURE_SAS_FILE:-/root/.laprizza-backup/azure-sas}
REGISTER=${ERASURE_REGISTER:-/root/.laprizza-backup/erasure-register}
CHECKS=${CHECKS_FILE:-/usr/local/share/laprizza/restore-checks.js}
APPLY_ERASURES=${APPLY_ERASURES_CMD:-/usr/local/sbin/laprizza-apply-erasures}
ALERT=${ALERT_CMD:-/usr/local/sbin/laprizza-alert}
ADMIN_GROUP=${ADMIN_GROUP:-laprizza-admin}
IMAGE=${MONGO_IMAGE:-mongo:7.0.50}   # same version as the live database (infra/docker-compose.yml)
MAX_AGE_DAYS=2
KEEP_EVIDENCE=30
ACCOUNT=${AZURE_STORAGE_ACCOUNT:-laprizzabackups}   # storage account of the backups (set in cron)
DEST=az:laprizza-backups
TEST_DB_CONTAINER=laprizza-restore-test

RUN=$(date -u +%Y%m%dT%H%M%SZ)
STARTED=$(date +%s)
FILE="" SUM="" BACKUP_DATE="" MONGO_VERSION="" ERASURES=0 RESULTS="{}"

log() { logger -t laprizza-restore-test -p "local1.$1" "run=$RUN db=$DB $2"; }

# Evidence of the run, kept after the cleanup: what was restored, the counts, every check and the time
evidence() {
  mkdir -p "$EVIDENCE_DIR"
  chgrp "$ADMIN_GROUP" "$EVIDENCE_DIR" 2>/dev/null || true
  chmod 750 "$EVIDENCE_DIR"
  local out="$EVIDENCE_DIR/restore-$RUN.json"
  jq -n --arg account "$ACCOUNT" --arg run "$RUN" --arg result "$1" --arg reason "$2" --arg file "$FILE" --arg sha256 "$SUM" \
    --arg date "$BACKUP_DATE" --arg mongo "$MONGO_VERSION" --argjson erasures "$ERASURES" \
    --argjson duration "$(( $(date +%s) - STARTED ))" --argjson db "$RESULTS" \
    '{run: $run, result: $result, reason: $reason,
      backup: {file: $file, sha256: $sha256, date: $date, source: ("azure://" + $account + "/laprizza-backups")},
      restoredWith: $mongo, erasuresReapplied: $erasures, durationSeconds: $duration} + $db' > "$out"
  chgrp "$ADMIN_GROUP" "$out" 2>/dev/null || true
  chmod 640 "$out"
  ls -1t "$EVIDENCE_DIR"/restore-*.json | tail -n +$(( KEEP_EVIDENCE + 1 )) | xargs -r rm -f
}

fail() {
  trap - ERR
  log err "END FAILED ${FILE:-no backup}: $1 ($(( $(date +%s) - STARTED ))s)"
  evidence FAILED "$1" || true
  "$ALERT" raise restore-validation "$RUN" "restore test of ${FILE:-the latest backup} failed: $1" || true
  exit 1
}

# The temporary database and the downloaded files never outlive the run, whatever happens
cleanup() {
  docker rm -fv "$TEST_DB_CONTAINER" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap 'fail "unexpected error at line $LINENO"' ERR

# Only one run at a time; the cleanup is armed only after the lock, so it never removes another run
exec 9>"$LOCK"
flock -n 9 || fail "another restore test is in progress"
trap cleanup EXIT
cleanup
mkdir -p "$WORK"

log info "START restore test from azure://$ACCOUNT/laprizza-backups"

# 1. Newest copy in Azure with a validation marker (SYS13), downloaded and compared with the marker
[ -r "$SAS_FILE" ] || fail "cannot read the Azure SAS token"
export RCLONE_CONFIG_AZ_TYPE=azureblob
SAS=$(tr -d '\n' < "$SAS_FILE")
export RCLONE_CONFIG_AZ_SAS_URL="https://$ACCOUNT.blob.core.windows.net/laprizza-backups?$SAS"
export RCLONE_AZUREBLOB_NO_CHECK_CONTAINER=true
RCLONE="rclone --retries 3 --low-level-retries 5 --contimeout 20s --timeout 60s"

LIST=$($RCLONE lsf --include "${DB}_*.gz.enc*" "$DEST" 2>/dev/null) || fail "cannot list azure://$ACCOUNT/laprizza-backups"
for candidate in $(grep '\.gz\.enc$' <<< "$LIST" | sort -r || true); do
  if grep -qx "$candidate.sha256" <<< "$LIST"; then FILE=$candidate; break; fi
done
[ -n "$FILE" ] || fail "no validated backup in azure://$ACCOUNT/laprizza-backups"

BACKUP_DATE=$(sed -E 's/.*_([0-9]{4})([0-9]{2})([0-9]{2})\.gz\.enc/\1-\2-\3/' <<< "$FILE")
AGE=$(( ( $(date -u +%s) - $(date -u -d "$BACKUP_DATE" +%s) ) / 86400 ))
[ "$AGE" -le "$MAX_AGE_DAYS" ] || fail "the latest validated backup is $AGE days old"

$RCLONE copyto "$DEST/$FILE" "$WORK/$FILE" 2>/dev/null || fail "download of $FILE failed"
SUM=$(sha256sum < "$WORK/$FILE" | cut -d' ' -f1)
[ "$SUM" = "$($RCLONE cat "$DEST/$FILE.sha256" 2>/dev/null)" ] || fail "the downloaded copy differs from its validation marker"
log info "DOWNLOADED $FILE sha256=$SUM"

# 2. Decrypt it and check that the dump is a complete gzip file
openssl enc -d -aes-256-cbc -pbkdf2 -iter 100000 -pass file:"$PASSPHRASE" -in "$WORK/$FILE" -out "$WORK/$DB.gz" 2>/dev/null \
  && gzip -t "$WORK/$DB.gz" \
  || fail "the copy cannot be decrypted and read"
rm -f "$WORK/$FILE"

# 3. Temporary database: no network (no client can connect), no volume, limited memory and CPU
docker run -d --rm --name "$TEST_DB_CONTAINER" --network none --memory 768m --cpus 1 \
  --label laprizza.purpose=restore-test "$IMAGE" --bind_ip 127.0.0.1 --wiredTigerCacheSizeGB 0.25 >/dev/null \
  || fail "cannot start the temporary database"
for _ in $(seq 1 30); do
  grep -qx 1 <<<"$(docker exec "$TEST_DB_CONTAINER" mongosh --quiet --eval 'db.runCommand({ ping: 1 }).ok' 2>/dev/null)" && break
  sleep 2
done
grep -qx 1 <<<"$(docker exec "$TEST_DB_CONTAINER" mongosh --quiet --eval 'db.runCommand({ ping: 1 }).ok' 2>/dev/null)" \
  || fail "the temporary database did not start"
MONGO_VERSION=$(docker exec "$TEST_DB_CONTAINER" mongod --version | sed -n 1p)

# 4. Restore into the temporary database only
docker exec -i "$TEST_DB_CONTAINER" mongorestore --quiet --archive --gzip < "$WORK/$DB.gz" \
  || fail "mongorestore error"
rm -f "$WORK/$DB.gz"
log info "RESTORED $FILE into the temporary container $TEST_DB_CONTAINER ($MONGO_VERSION)"

# 5. Re-apply the erasure register (SYS08), as in a real recovery, so erased data is not brought back
ERASED=""
if [ -f "$REGISTER" ]; then
  ERASED=$(awk -F'\t' '$1 !~ /^#/ && $2 == "erase" { printf "%s/%s ", $3, $4 }' "$REGISTER")
  ERASURE_REGISTER="$REGISTER" "$APPLY_ERASURES" "$TEST_DB_CONTAINER" >/dev/null || fail "erasure re-application error"
fi
ERASURES=$(wc -w <<< "$ERASED")
log info "ERASURES re-applied: $ERASURES"

# 6. Integrity and business checks
docker cp "$CHECKS" "$TEST_DB_CONTAINER:/tmp/checks.js" >/dev/null || fail "cannot copy the checks"
RESULTS=$(docker exec -e ERASED="$ERASED" "$TEST_DB_CONTAINER" mongosh --quiet "$DB" /tmp/checks.js 2>/dev/null | tail -1)
jq -e . >/dev/null 2>&1 <<< "$RESULTS" || { RESULTS="{}"; fail "the integrity checks did not run"; }
FAILED=$(jq -r '[.checks[] | select(.failures > 0) | .name] | join("; ")' <<< "$RESULTS")
[ -z "$FAILED" ] || fail "integrity checks failed: $FAILED"

TOTAL=$(jq '.checks | length' <<< "$RESULTS")
DOCS=$(jq '[.counts[]] | add' <<< "$RESULTS")
evidence SUCCESS ""
log info "END SUCCESS $FILE restored and validated: $TOTAL checks passed, $DOCS documents ($(( $(date +%s) - STARTED ))s)"
"$ALERT" clear restore-validation "$RUN" "validated restore of $FILE" || true
