#!/usr/bin/env bash
# SYS02 - Host firewall layer, in front of the Nginx allowlist.
#
#   SSH (22)       only from the DEI LAN/VPN and from the CI/CD runner (deploy-runner)
#   SMB (445)      only from the DEI LAN/VPN (SYS04)
#   Application    the port published by Docker only from the DEI LAN/VPN.
#                  ufw rules do not apply to ports published by Docker (they are
#                  forwarded to the container, not delivered to the host), so this
#                  rule lives in the DOCKER-USER chain, loaded by ufw at boot.
#
# The Nginx allowlist (frontend/network/allowed-clients.conf, SYS03) stays as the
# second layer for the application: it answers 403 and logs the request.
#
# Dropped connections are logged through NFLOG and ulogd2 to /var/log/ulog/laprizza-fw.log.
# app-server is an LXC container, and the kernel does not deliver the messages of the LOG target
# (nor those of ufw logging) to a container, so LOG would count packets without writing them.
#
# Usage (as root):
#   laprizza-host-firewall apply     apply the rules; they are undone after 10 minutes
#                                    unless confirmed, so a wrong rule cannot lock SSH out
#   laprizza-host-firewall confirm   keep the rules
#   laprizza-host-firewall rollback  remove the host firewall layer
#   laprizza-host-firewall status    show the rules in force
set -euo pipefail

DEI_NET="${DEI_NET:-10.8.0.0/16}"
DEPLOY_RUNNER="${DEPLOY_RUNNER:-10.0.20.10}"
EXT_IF="${EXT_IF:-eth0}"
APP_PORT="${APP_PORT:-80}"
AFTER_RULES="${AFTER_RULES:-/etc/ufw/after.rules}"
ULOGD_CONF="${ULOGD_CONF:-/etc/ulogd.conf}"
NFLOG_GROUP=32
FW_LOG="/var/log/ulog/laprizza-fw.log"
ROLLBACK_UNIT="laprizza-firewall-rollback"
ROLLBACK_AFTER="10min"
BEGIN="# BEGIN LAPRIZZA SYS02 DOCKER-USER"
END="# END LAPRIZZA SYS02 DOCKER-USER"

remove_block() {
	sed -i "/^$BEGIN\$/,/^$END\$/d" "$AFTER_RULES"
}

write_block() {
	remove_block
	cat >>"$AFTER_RULES" <<EOF
$BEGIN
*filter
:DOCKER-USER - [0:0]
-A DOCKER-USER -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN
-A DOCKER-USER -i $EXT_IF -p tcp -m conntrack --ctorigdstport $APP_PORT --ctdir ORIGINAL -s $DEI_NET -j RETURN
-A DOCKER-USER -i $EXT_IF -p tcp -m conntrack --ctorigdstport $APP_PORT --ctdir ORIGINAL -m limit --limit 6/min --limit-burst 10 -j NFLOG --nflog-group $NFLOG_GROUP --nflog-prefix "[LAPRIZZA-FW APP DROP]"
-A DOCKER-USER -i $EXT_IF -p tcp -m conntrack --ctorigdstport $APP_PORT --ctdir ORIGINAL -j DROP
-A DOCKER-USER -j RETURN
# ufw drops 445 without logging in the first rules of ufw-after-input, so the jump goes first.
:LAPRIZZA-HOST-LOG - [0:0]
-A LAPRIZZA-HOST-LOG -i $EXT_IF -p tcp -m multiport --dports 22,445 -m conntrack --ctstate NEW -m limit --limit 6/min --limit-burst 10 -j NFLOG --nflog-group $NFLOG_GROUP --nflog-prefix "[LAPRIZZA-FW HOST DROP]"
-I ufw-after-input 1 -j LAPRIZZA-HOST-LOG
COMMIT
$END
EOF
}

# ulogd2 reads NFLOG group $NFLOG_GROUP and writes it to $FW_LOG (rotated by the
# logrotate file of the package). The log holds client addresses, so only root, the
# ulog daemon and the adm group can read it, as after each rotation.
setup_ulogd() {
	command -v ulogd >/dev/null || { echo "ulogd2 is not installed (apt-get install ulogd2)" >&2; exit 1; }
	sed -i -E "/^\[log1\]/,/^\[/ s/^group=.*/group=$NFLOG_GROUP/" "$ULOGD_CONF"
	sed -i -E "/^\[emu1\]/,/^\[/ s#^file=.*#file=\"$FW_LOG\"#" "$ULOGD_CONF"
	touch "$FW_LOG"
	chown ulog:adm "$FW_LOG"
	chmod 640 "$FW_LOG"
	systemctl enable --quiet ulogd2
	systemctl restart ulogd2
}

status() {
	ufw status verbose
	echo "DOCKER-USER:"
	iptables -S DOCKER-USER
	echo "LAPRIZZA-HOST-LOG:"
	iptables -S LAPRIZZA-HOST-LOG
	echo "ulogd2: $(systemctl is-active ulogd2), NFLOG group $NFLOG_GROUP -> $FW_LOG"
}

[ "$(id -u)" -eq 0 ] || { echo "must run as root" >&2; exit 1; }

case "${1:-}" in
apply)
	ip link show "$EXT_IF" >/dev/null
	setup_ulogd
	systemctl stop "$ROLLBACK_UNIT.timer" 2>/dev/null || true
	systemd-run --quiet --unit="$ROLLBACK_UNIT" --on-active="$ROLLBACK_AFTER" \
		"$(readlink -f "$0")" rollback
	write_block
	if ! iptables-restore --noflush --test <"$AFTER_RULES"; then
		remove_block
		systemctl stop "$ROLLBACK_UNIT.timer"
		echo "invalid DOCKER-USER rules, nothing applied" >&2
		exit 1
	fi
	ufw default deny incoming >/dev/null
	ufw default allow outgoing >/dev/null
	ufw default deny routed >/dev/null
	ufw allow proto tcp from "$DEI_NET" to any port 22 comment 'SSH from DEI LAN/VPN' >/dev/null
	ufw allow proto tcp from "$DEPLOY_RUNNER" to any port 22 comment 'SSH from the CI/CD runner (deploy-runner)' >/dev/null
	ufw allow proto tcp from "$DEI_NET" to any port 445 comment 'SMB (SYS04) from DEI LAN/VPN' >/dev/null
	ufw logging off >/dev/null
	if grep -q "^Status: active" <<<"$(ufw status)"; then ufw reload >/dev/null; else ufw --force enable >/dev/null; fi
	status
	echo "Applied. Run '$0 confirm' within $ROLLBACK_AFTER, otherwise the rules are removed."
	;;
confirm)
	systemctl stop "$ROLLBACK_UNIT.timer"
	echo "Confirmed: the rollback was cancelled."
	;;
rollback)
	ufw --force disable >/dev/null
	remove_block
	iptables -F DOCKER-USER
	{ iptables -F LAPRIZZA-HOST-LOG && iptables -X LAPRIZZA-HOST-LOG; } 2>/dev/null || true
	echo "Host firewall layer removed."
	;;
status)
	status
	;;
*)
	echo "usage: $0 apply|confirm|rollback|status" >&2
	exit 2
	;;
esac
