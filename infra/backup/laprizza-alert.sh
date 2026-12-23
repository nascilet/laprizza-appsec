#!/bin/bash
# SYS15 - Persistent administrator alerts for backups (SYS08, SYS13) and restore validation (SYS18).
#
#   laprizza-alert raise <id> <run> <message>   create the alert, or record one more failure
#   laprizza-alert clear <id> <run> <reason>    remove the alert after a validated success
#   laprizza-alert list                         print the active alerts and overdue successes
#
# Ids: backup-hourly and backup-offsite (SYS08), backup-cloud (SYS13), restore-validation (SYS18).
# Each id is cleared only by a validated success of the same kind, so the alerts are independent.
# One file per active alert in ALERT_DIR, readable by root and the laprizza-admin group only.
# Every validated success also records its time in <id>.ok, so that a job that stops running
# (for example, cron stopped) is reported as overdue even though it never failed.
set -euo pipefail
umask 027

ALERT_DIR=${ALERT_DIR:-/var/lib/laprizza/alerts}
ADMIN_GROUP=${ADMIN_GROUP:-laprizza-admin}

log() { logger -t laprizza-alert -p "local1.$1" "$2" || true; }
usage() { echo "usage: laprizza-alert raise|clear <id> <run> <text> | list" >&2; exit 2; }

# Longest accepted time between two validated successes of each kind, in hours
max_hours() { case "$1" in backup-hourly|backup-offsite) echo 2 ;; *) echo 26 ;; esac; }

valid_id() { [[ "$1" =~ ^(backup-hourly|backup-offsite|backup-cloud|restore-validation)$ ]] || usage; }

prepare_dir() {
  mkdir -p "$ALERT_DIR"
  chown "root:$ADMIN_GROUP" "$ALERT_DIR" 2>/dev/null || true
  chmod 750 "$ALERT_DIR"
}

case "${1:-}" in
  raise)
    [ $# -eq 4 ] || usage; valid_id "$2"
    id=$2 run=$3 text=$4 file="$ALERT_DIR/$2.alert" now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
    prepare_dir
    first=$now count=1
    if [ -f "$file" ]; then
      first=$(sed -n 's/^first=//p' "$file"); count=$(( $(sed -n 's/^count=//p' "$file") + 1 ))
    fi
    printf 'id=%s\nfirst=%s\nlast=%s\ncount=%s\nrun=%s\nmessage=%s\n' \
      "$id" "$first" "$now" "$count" "$run" "$text" > "$file.tmp"
    chgrp "$ADMIN_GROUP" "$file.tmp" 2>/dev/null || true
    chmod 640 "$file.tmp"
    mv "$file.tmp" "$file"
    log crit "ALERT RAISED id=$id run=$run count=$count: $text"
    ;;
  clear)
    [ $# -eq 4 ] || usage; valid_id "$2"
    file="$ALERT_DIR/$2.alert"
    prepare_dir
    date -u +%s > "$ALERT_DIR/$2.ok"
    chgrp "$ADMIN_GROUP" "$ALERT_DIR/$2.ok" 2>/dev/null || true
    chmod 640 "$ALERT_DIR/$2.ok"
    if [ -f "$file" ]; then
      rm -f "$file"
      log notice "ALERT CLEARED id=$2 run=$3: $4"
    fi
    ;;
  list)
    shopt -s nullglob
    for file in "$ALERT_DIR"/*.alert; do
      field() { sed -n "s/^$1=//p" "$file"; }
      printf '%s  since %s  last %s  (%s failures, run %s)\n    %s\n' \
        "$(field id)" "$(field first)" "$(field last)" "$(field count)" "$(field run)" "$(field message)"
    done
    for ok in "$ALERT_DIR"/*.ok; do
      id=$(basename "$ok" .ok) last=$(cat "$ok") max=$(max_hours "$(basename "$ok" .ok)")
      if [ $(( $(date -u +%s) - last )) -gt $(( max * 3600 )) ]; then
        printf '%s  overdue: no validated success since %s (expected at least every %s h)\n' \
          "$id" "$(date -u -d "@$last" +%Y-%m-%dT%H:%M:%SZ)" "$max"
      fi
    done
    ;;
  *) usage ;;
esac
