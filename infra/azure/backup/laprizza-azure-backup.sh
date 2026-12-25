#!/bin/bash
# SYS13 on Azure: daily encrypted backup of the "laprizza" database to Blob Storage.
# Runs as a scheduled Container Apps job. Same format and validation as the self-hosted
# script (infra/self-hosted/backup/laprizza-cloud-backup.sh), so the SYS18 restore test reads
# both, with two differences:
#   - no SAS token: the job's managed identity gets an OAuth token for Storage, and the
#     storage account refuses shared keys;
#   - the container has a time-based immutability policy, so a copy cannot be overwritten or
#     deleted before it expires, not even by this identity (ransomware, mistakes).
# Configuration (environment): MONGODB_URI, BACKUP_PASSPHRASE, STORAGE_ACCOUNT,
# BACKUP_CONTAINER, AZURE_CLIENT_ID; IDENTITY_ENDPOINT and IDENTITY_HEADER come from the platform.
set -Eeuo pipefail
umask 077

DB=laprizza
FILE=${DB}_$(date -u +%Y%m%d).gz.enc
WORK=$(mktemp -d)
RUN=$(date -u +%Y%m%dT%H%M%SZ)
STARTED=$(date +%s)
BLOB_URL="https://${STORAGE_ACCOUNT:?}.blob.core.windows.net/${BACKUP_CONTAINER:?}"

# Structured lines: Container Apps sends stdout to Log Analytics, where an alert rule
# (main.bicep) fires on "END FAILED" or on a missing "END SUCCESS".
log() { printf '%s level=%s run=%s db=%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" "$RUN" "$DB" "$2"; }
fail() { log error "END FAILED $FILE: $1 ($(( $(date +%s) - STARTED ))s)"; exit 1; }
trap 'rm -rf "$WORK"' EXIT
trap 'fail "unexpected error at line $LINENO"' ERR

: "${MONGODB_URI:?}" "${BACKUP_PASSPHRASE:?}" "${AZURE_CLIENT_ID:?}"
printf '%s' "$BACKUP_PASSPHRASE" > "$WORK/passphrase"
unset BACKUP_PASSPHRASE

token=$(curl -sSf --max-time 20 -H "X-IDENTITY-HEADER: $IDENTITY_HEADER" \
  "$IDENTITY_ENDPOINT?resource=https://storage.azure.com/&api-version=2019-08-01&client_id=$AZURE_CLIENT_ID" \
  | jq -r .access_token) || fail "no token for the managed identity"
blob() {  # blob <method> <name> [curl options...]
  local method=$1 name=$2; shift 2
  # HEAD through -X would make curl wait for a body that never comes, until the server drops
  # the connection: --head reads the headers only
  if [ "$method" = HEAD ]; then set -- --head "$@"; else set -- -X "$method" "$@"; fi
  curl -sS --max-time 300 --retry 3 -H "Authorization: Bearer $token" \
    -H "x-ms-version: 2023-11-03" "$@" "$BLOB_URL/$name"
}

log info "START $FILE to $BLOB_URL"

# Same day: an immutable copy already exists; keep it if it was validated
if [ "$(blob HEAD "$FILE" -o /dev/null -w '%{http_code}')" = 200 ]; then
  marker=$(blob GET "$FILE.sha256" -f 2>/dev/null || true)
  if [ -n "$marker" ] && [ "$marker" = "$(blob GET "$FILE" -f | sha256sum | cut -d' ' -f1)" ]; then
    log warning "END SKIPPED $FILE already validated"
    exit 0
  fi
  fail "$FILE exists but was never validated (immutable: it expires with the retention policy)"
fi

# 1-2. Dump and encrypt (AES-256, PBKDF2 100,000 iterations, as SYS08/SYS13)
mongodump --quiet --uri "$MONGODB_URI" --db "$DB" --archive --gzip > "$WORK/$DB.gz" || fail "mongodump error"
openssl enc -aes-256-cbc -pbkdf2 -iter 100000 -pass file:"$WORK/passphrase" -in "$WORK/$DB.gz" -out "$WORK/$FILE" \
  || fail "encryption error"

# 3. The encrypted copy decrypts and holds a complete gzip file
openssl enc -d -aes-256-cbc -pbkdf2 -iter 100000 -pass file:"$WORK/passphrase" -in "$WORK/$FILE" \
  | gzip -t || fail "the encrypted copy cannot be decrypted and read"
SUM=$(sha256sum < "$WORK/$FILE" | cut -d' ' -f1)

# 4. Upload over HTTPS, download it back and compare
code=$(blob PUT "$FILE" -H "x-ms-blob-type: BlockBlob" -H "Content-Type: application/octet-stream" \
  --data-binary @"$WORK/$FILE" -o "$WORK/put.out" -w '%{http_code}') || fail "upload error"
[ "$code" = 201 ] || fail "upload refused (HTTP $code): $(head -c 300 "$WORK/put.out")"
[ "$(blob GET "$FILE" -f | sha256sum | cut -d' ' -f1)" = "$SUM" ] || fail "the stored copy differs from the local file"

# 5. Mark it as validated
code=$(printf '%s' "$SUM" | blob PUT "$FILE.sha256" -H "x-ms-blob-type: BlockBlob" -H "Content-Type: text/plain" \
  --data-binary @- -o /dev/null -w '%{http_code}') || fail "marker upload error"
[ "$code" = 201 ] || fail "marker refused (HTTP $code)"

log info "END SUCCESS $FILE validated sha256=$SUM size=$(stat -c %s "$WORK/$FILE") ($(( $(date +%s) - STARTED ))s)"
