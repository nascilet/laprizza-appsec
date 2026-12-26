#!/usr/bin/env bash
# Builds and starts the local Jenkins of ci/jenkins, then runs the security pipeline once.
#
#   ci/jenkins/run.sh          start Jenkins (http://127.0.0.1:8090) and run the pipeline
#   ci/jenkins/run.sh down     stop it and delete its data
#
# Optional environment: SONAR_HOST_URL and SONAR_TOKEN (SonarQube stage), DEPENDENCY_CHECK=true.
#
# Jenkins uses the host's Docker daemon, so the scanners' bind mounts must name host paths:
# its home (and so every workspace) lives at the same path on the host and in the container.
# It shares the host network so the pipeline reaches the DAST stack on 127.0.0.1:8080.
set -Eeuo pipefail
umask 077

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
NAME=laprizza-jenkins
HOME_DIR=${JENKINS_LOCAL_HOME:-${XDG_CACHE_HOME:-$HOME/.cache}/laprizza-jenkins}
URL=http://127.0.0.1:8090

if [[ "${1:-}" == down ]]; then
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  # Files written by the pipeline's containers belong to this user (same uid as Jenkins)
  rm -rf "$HOME_DIR"
  exit 0
fi

docker build -q -t "$NAME" "$HERE" >/dev/null
mkdir -p "$HOME_DIR"
[[ -s "$HOME_DIR/.admin-password" ]] || openssl rand -hex 16 > "$HOME_DIR/.admin-password"
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" --network host \
  --user "$(id -u):$(id -g)" --group-add "$(stat -c %g /var/run/docker.sock)" \
  -e JENKINS_HOME="$HOME_DIR" -e HOME="$HOME_DIR" -e JENKINS_OPTS="--httpListenAddress=127.0.0.1 --httpPort=8090" \
  -e JENKINS_ADMIN_PASSWORD="$(cat "$HOME_DIR/.admin-password")" -e SONAR_HOST_URL -e SONAR_TOKEN \
  -v "$HOME_DIR":"$HOME_DIR" -v /var/run/docker.sock:/var/run/docker.sock \
  -v "$ROOT":/repo:ro "$NAME" >/dev/null

auth=(--user "admin:$(cat "$HOME_DIR/.admin-password")")
for _ in $(seq 1 90); do curl -fs "${auth[@]}" -o /dev/null "$URL/job/laprizza-security/" && break; sleep 2; done
cookies="$HOME_DIR/.cookies"
crumb=$(curl -fsS "${auth[@]}" -c "$cookies" "$URL/crumbIssuer/api/json" | python3 -c 'import json,sys; c=json.load(sys.stdin); print(c["crumbRequestField"] + ":" + c["crumb"])')
# The first run of a job does not know its parameters yet: plain build then
curl -fsS "${auth[@]}" -b "$cookies" -H "$crumb" -X POST "$URL/job/laprizza-security/buildWithParameters?DEPENDENCY_CHECK=${DEPENDENCY_CHECK:-false}" 2>/dev/null \
  || curl -fsS "${auth[@]}" -b "$cookies" -H "$crumb" -X POST "$URL/job/laprizza-security/build"
echo "Jenkins: $URL (user admin, password in $HOME_DIR/.admin-password)"
echo "Pipeline started: $URL/job/laprizza-security/"
