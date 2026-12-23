#!/usr/bin/env bash
# SYS08 - LaPrizza backup: MongoDB database, shared resources (SYS04) and server configuration.
# Each run creates one AES-256 encrypted archive in BACKUP_DIR, validates it, copies it to the
# off-site host, and records the result in backups.log and in the system log (SYS15).
# Usage: laprizza-backup [reason]   (reason: scheduled, pre-deploy, manual)
set -Eeuo pipefail
umask 077

MONGO_CONTAINER=${MONGO_CONTAINER:-laprizza-mongodb-1}
APP_DIR=${APP_DIR:-/opt/laprizza}
SHARED_PARENT=${SHARED_PARENT:-/srv/laprizza}
BACKUP_DIR=${BACKUP_DIR:-/var/backups/laprizza}
PASSPHRASE_FILE=${PASSPHRASE_FILE:-/root/.laprizza-backup/passphrase}
ALERT=${ALERT_CMD:-/usr/local/sbin/laprizza-alert}
RETENTION_DAYS=7
LOG_FILE="$BACKUP_DIR/backups.log"
REMOTE=${OFFSITE_REMOTE:-laprizza-backup@backup.example.internal}   # off-site host, restricted account
REMOTE_DIR=backups
SSH_CMD="ssh -i /root/.ssh/laprizza-backup -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20"
REASON="${1:-manual}"

STAMP=$(date -u +%Y%m%dT%H%M%SZ)
NAME="laprizza-$STAMP.tar.enc"
OUT="$BACKUP_DIR/$NAME"
WORK=$(mktemp -d)

# backups.log keeps the SYS08 format; the system log gets the same event with a severity (SYS15)
log() {
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $2" >> "$LOG_FILE"
  logger -t laprizza-backup -p "local1.$1" "run=$STAMP db=laprizza $2" || true
}
failed() {
  [ -z "${WRITING:-}" ] || rm -f "$OUT"   # only the archive this run started to write
  log err "FAILED $STAMP ($REASON) $1"
  "$ALERT" raise backup-hourly "$STAMP" "hourly backup failed: $1" || true
  exit 1
}
trap 'rm -rf "$WORK"' EXIT
trap 'failed "unexpected error at line $LINENO"' ERR

# Only one backup at a time
exec 9>"$BACKUP_DIR/.lock"
flock -n 9 || { log warning "SKIPPED $STAMP ($REASON) another backup is running"; exit 1; }

log info "START $STAMP ($REASON)"

# 1. Database: consistent dump of the running database and number of documents per collection
docker exec "$MONGO_CONTAINER" mongodump --quiet --db laprizza --archive --gzip > "$WORK/mongodb-laprizza.archive.gz" \
  || failed "database dump error"
docker exec "$MONGO_CONTAINER" mongosh --quiet laprizza --eval \
  'db.getCollectionNames().sort().forEach(c => print(c, db[c].countDocuments()))' > "$WORK/collection-counts.txt" \
  || failed "collection count error"

# 2. Shared resources, keeping owners, group and permissions
tar -C "$SHARED_PARENT" -cpf "$WORK/shared.tar" shared || failed "shared resources copy error"

# 3. Server configuration (contains secrets, protected by the encryption below)
tar -C "$APP_DIR" -cpf "$WORK/config.tar" .env deploy.conf docker-compose.yml current_version network \
  || failed "server configuration copy error"

# 4. One archive, encrypted with AES-256
WRITING=1
tar -C "$WORK" -cf - . | openssl enc -aes-256-cbc -salt -pbkdf2 -iter 100000 \
  -pass file:"$PASSPHRASE_FILE" -out "$OUT" || failed "encryption error"

# 5. Validation (SYS15): the archive decrypts and holds the database dump and the collection counts
openssl enc -d -aes-256-cbc -pbkdf2 -iter 100000 -pass file:"$PASSPHRASE_FILE" -in "$OUT" \
  | tar -tf - > "$WORK/contents.txt" || failed "the archive cannot be decrypted and read"
grep -q 'mongodb-laprizza.archive.gz$' "$WORK/contents.txt" && grep -q 'collection-counts.txt$' "$WORK/contents.txt" \
  || failed "the archive does not contain the database dump"

# 6. Retention: remove local archives older than RETENTION_DAYS days, logging each one
find "$BACKUP_DIR" -maxdepth 1 -name 'laprizza-*.tar.enc' -mtime +"$RETENTION_DAYS" -print -delete \
  | while read -r old; do log info "RETENTION removed $(basename "$old") (older than $RETENTION_DAYS days)"; done

log info "SUCCESS $STAMP ($REASON) $(du -h "$OUT" | cut -f1) $NAME"
"$ALERT" clear backup-hourly "$STAMP" "validated hourly backup $NAME" || true

# 7. Off-site copy through SSH and the same retention on the off-site host.
#    A failure here keeps the validated local backup and is recorded as OFFSITE_FAILED.
if rsync -a -e "$SSH_CMD" "$OUT" "$REMOTE:$REMOTE_DIR/" 2>>"$LOG_FILE" \
   && $SSH_CMD "$REMOTE" "find $REMOTE_DIR -maxdepth 1 -name 'laprizza-*.tar.enc' -mtime +$RETENTION_DAYS -delete" 2>>"$LOG_FILE"; then
  log info "OFFSITE_OK $STAMP $NAME"
  "$ALERT" clear backup-offsite "$STAMP" "off-site copy $NAME" || true
else
  log err "OFFSITE_FAILED $STAMP $NAME"
  "$ALERT" raise backup-offsite "$STAMP" "copy of $NAME to $REMOTE failed" || true
fi

echo "Backup created: $OUT"
