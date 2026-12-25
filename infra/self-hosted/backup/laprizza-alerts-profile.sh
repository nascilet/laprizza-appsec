# shellcheck shell=sh
# SYS15 - shows the active backup alerts when an administrator opens a terminal.
# Installed as /etc/profile.d/laprizza-alerts.sh; only root and laprizza-admin can read the alerts.
case $- in *i*) ;; *) return 0 2>/dev/null || exit 0 ;; esac
if [ "$(id -u)" -eq 0 ] || id -nG | tr ' ' '\n' | grep -qx laprizza-admin; then
    laprizza_alerts=$(/usr/local/sbin/laprizza-alert list 2>/dev/null)
    if [ -n "$laprizza_alerts" ]; then
        printf '\n*** LaPrizza: active backup alerts ***\n%s\n\n' "$laprizza_alerts"
    fi
    unset laprizza_alerts
fi
