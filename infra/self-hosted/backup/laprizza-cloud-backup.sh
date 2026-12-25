#!/bin/bash
# SYS13 - Daily backup of the MongoDB database "laprizza" to Azure Blob Storage
#
# A copy is "validated" when it decrypts, its dump is readable, and the copy downloaded back from
# Azure has the same SHA-256 as the local file. Only then is <file>.sha256 written next to it, and
# only a validated copy stops a same-day rerun.
set -Eeuo pipefail
umask 077

DB=laprizza
DIR=${BACKUP_DIR:-/var/backups/laprizza-cloud}
PASSPHRASE=${PASSPHRASE_FILE:-/root/.laprizza-backup/passphrase}
ACCOUNT=${AZURE_STORAGE_ACCOUNT:-laprizzabackups}   # storage account of the backups (set in cron)
CONTAINER=laprizza-backups
SAS_FILE=${AZURE_SAS_FILE:-/root/.laprizza-backup/azure-sas}
DEST="az:$CONTAINER"
ALERT=${ALERT_CMD:-/usr/local/sbin/laprizza-alert}

RUN=$(date -u +%Y%m%dT%H%M%SZ)
FILE=${DB}_$(date +%Y%m%d).gz.enc
STARTED=$(date +%s)

log() { logger -t laprizza-cloud-backup -p "local0.$1" "run=$RUN db=$DB $2"; }
fail() {
  log err "END FAILED $FILE: $1 ($(( $(date +%s) - STARTED ))s)"
  "$ALERT" raise backup-cloud "$RUN" "cloud backup $FILE failed: $1" || true
  exit 1
}

mkdir -p "$DIR"
chmod 700 "$DIR"
# The copy is kept in Azure; app-server keeps its own local copies (SYS08), so no file is left here
trap 'rm -f "$DIR/$DB.gz" "$DIR/check.gz" "$DIR/$FILE"' EXIT
trap 'fail "unexpected error at line $LINENO"' ERR

# Only one run at a time (cron and a manual run)
exec 9>"$DIR/.lock"
flock -n 9 || fail "another run is in progress"

log info "START $FILE to azure://$ACCOUNT/$CONTAINER"

# rclone reads the container SAS from the environment: it never appears in a command line or a file
# other than SAS_FILE. The token cannot delete (section 3.2 of the SYS13 README).
[ -r "$SAS_FILE" ] || fail "cannot read the Azure SAS token"
export RCLONE_CONFIG_AZ_TYPE=azureblob
SAS=$(tr -d '\n' < "$SAS_FILE")
export RCLONE_CONFIG_AZ_SAS_URL="https://$ACCOUNT.blob.core.windows.net/$CONTAINER?$SAS"
export RCLONE_AZUREBLOB_NO_CHECK_CONTAINER=true
RCLONE="rclone --retries 3 --low-level-retries 5 --contimeout 20s --timeout 60s"

# Same day: keep today's copy only if it was validated (its .sha256 matches the copy in Azure)
if marker=$($RCLONE cat "$DEST/$FILE.sha256" 2>/dev/null) && [ -n "$marker" ] \
   && [ "$marker" = "$($RCLONE cat "$DEST/$FILE" 2>/dev/null | sha256sum | cut -d' ' -f1)" ]; then
  log warning "END SKIPPED $FILE already validated in azure://$ACCOUNT/$CONTAINER"
  exit 0
fi
if [ -n "$($RCLONE lsf "$DEST/$FILE" 2>/dev/null)" ]; then
  log warning "REPLACING $FILE in azure://$ACCOUNT/$CONTAINER: it was never validated (the old version is kept by blob versioning)"
fi

# 1. Dump the database (compressed)
docker exec laprizza-mongodb-1 mongodump --quiet --db $DB --archive --gzip > "$DIR/$DB.gz" \
  || fail "mongodump error"

# 2. Encrypt it (symmetric AES-256, same passphrase as SYS08): Azure never receives readable data
openssl enc -aes-256-cbc -pbkdf2 -iter 100000 -pass file:"$PASSPHRASE" -in "$DIR/$DB.gz" -out "$DIR/$FILE" \
  || fail "encryption error"

# 3. Validate the encrypted copy: it decrypts and the dump inside is a complete gzip file
openssl enc -d -aes-256-cbc -pbkdf2 -iter 100000 -pass file:"$PASSPHRASE" -in "$DIR/$FILE" -out "$DIR/check.gz" \
  && gzip -t "$DIR/check.gz" \
  || fail "the encrypted copy cannot be decrypted and read"
SUM=$(sha256sum < "$DIR/$FILE" | cut -d' ' -f1)

# 4. Upload to Azure over HTTPS, then download it back and compare the SHA-256
$RCLONE copyto "$DIR/$FILE" "$DEST/$FILE" 2>/dev/null || fail "upload to azure://$ACCOUNT/$CONTAINER failed"
[ "$($RCLONE cat "$DEST/$FILE" 2>/dev/null | sha256sum | cut -d' ' -f1)" = "$SUM" ] \
  || fail "the copy in azure://$ACCOUNT/$CONTAINER differs from the local file"

# 5. Mark the copy as validated
echo "$SUM" | $RCLONE rcat "$DEST/$FILE.sha256" 2>/dev/null || fail "could not record the validation in Azure"

log info "END SUCCESS $FILE validated in azure://$ACCOUNT/$CONTAINER sha256=$SUM ($(( $(date +%s) - STARTED ))s)"
"$ALERT" clear backup-cloud "$RUN" "validated cloud backup $FILE" || true
