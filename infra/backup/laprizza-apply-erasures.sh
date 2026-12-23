#!/usr/bin/env bash
# SYS08 - Re-applies completed personal-data erasure requests after a restore,
# so that a restored backup never brings erased data back into use.
# Usage: laprizza-apply-erasures <mongodb-container>
# Register: one request per line, tab-separated: <date> erase <collection> <id>
# The id is the domain identity stored as _id (ADR-0024), e.g. CUS-000001 or a UUID.
set -euo pipefail

CONTAINER="${1:?Usage: laprizza-apply-erasures <mongodb-container>}"
REGISTER="${ERASURE_REGISTER:-/root/.laprizza-backup/erasure-register}"

[ -f "$REGISTER" ] || { echo "No erasure register: nothing to apply"; exit 0; }

while IFS=$'\t' read -r date action collection id; do
  # Skip empty lines and comments
  [ -z "$date" ] || [ "${date:0:1}" = "#" ] && continue
  if [ "$action" != erase ] || ! [[ "$collection" =~ ^[a-z_]+$ ]] || ! [[ "$id" =~ ^[A-Za-z0-9_-]{1,64}$ ]]; then
    echo "Invalid entry ignored: $date $action $collection $id" >&2
    continue
  fi
  deleted=$(docker exec "$CONTAINER" mongosh --quiet laprizza --eval \
    "print(db.getCollection('$collection').deleteOne({_id: '$id'}).deletedCount)")
  echo "$date erase $collection $id -> deleted: $deleted"
done < "$REGISTER"