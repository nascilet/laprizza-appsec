#!/bin/sh
# SYS12 - Starts the entry proxy and keeps its list of SPA replicas up to date.
# Nginx reads the replica addresses ("frontend") when it starts or reloads. A replica
# that is restarted or recreated can come back with another address, so every 5 s the
# addresses are compared and, when they change, Nginx is reloaded. A reload is graceful:
# requests in progress finish with the previous list. During a deployment (marker file
# written by deploy.sh) the deployment itself reloads the proxy, once the new replicas are
# healthy, so the check waits.
CONF=/etc/nginx/laprizza/proxy.conf
DEPLOYING=/etc/nginx/laprizza/.deploying

replicas() { getent ahostsv4 frontend | awk '{ print $1 }' | sort -u | tr '\n' ' '; }

last=$(replicas)
(
	while sleep 5; do
		[ -e "$DEPLOYING" ] && continue
		now=$(replicas)
		# No address at all (no replica running): keep the last list, the proxy answers 502
		if [ -n "$now" ] && [ "$now" != "$last" ]; then
			echo "replicas changed: [$last] -> [$now], reloading" >&2
			nginx -c "$CONF" -s reload && last=$now
		fi
	done
) &
exec nginx -c "$CONF" -g 'daemon off;'
