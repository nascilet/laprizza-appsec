#!/usr/bin/env bash
# SYS01 - LaPrizza production deployment (app-server), invoked through restricted SSH.
# Usage: deploy.sh <40-character-commit-sha>
set -Eeuo pipefail
umask 077

DEPLOY_DIR="${DEPLOY_DIR:-/opt/laprizza}"
KEEP_RELEASES="${KEEP_RELEASES:-5}"
WAIT_TIMEOUT="${WAIT_TIMEOUT:-180}"
PRUNE_IMAGES="${PRUNE_IMAGES:-false}"
CURRENT_FILE="$DEPLOY_DIR/current_version"
FAILED_FILE="$DEPLOY_DIR/failed_version"
RELEASES_LOG="$DEPLOY_DIR/releases.log"
COMPOSE_FILE="$DEPLOY_DIR/docker-compose.yml"
# SYS12: configuration of the entry proxy, mounted into it by the Compose file
PROXY_CONF_DIR="$DEPLOY_DIR/proxy/nginx"

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" | tee -a "$RELEASES_LOG"; }
is_sha() { [[ "${1:-}" =~ ^[0-9a-f]{40}$ ]]; }

if (( $# != 1 )) || ! is_sha "$1"; then
    echo 'Usage: deploy.sh <40-character-commit-sha>' >&2
    exit 2
fi
TARGET="$1"
cd "$DEPLOY_DIR"
[[ -r "$DEPLOY_DIR/deploy.conf" ]] || { echo 'ERROR: missing deploy.conf' >&2; exit 1; }
# shellcheck source=/dev/null
source "$DEPLOY_DIR/deploy.conf"
: "${IMAGE_PREFIX:?IMAGE_PREFIX must be defined in deploy.conf}"
export IMAGE_PREFIX

# Append mode preserves the lock inode shared with SYS03's allowlist updater.
exec 9>>"$DEPLOY_DIR/.deploy.lock"
if ! flock -n 9; then
    echo 'ERROR: another deployment or network-policy update is running' >&2
    exit 1
fi

# SYS12: while the replicas are being replaced, the entry proxy does not follow replica
# changes by itself; the deployment reloads it once the new replicas are healthy.
DEPLOYING_MARK="$PROXY_CONF_DIR/.deploying"
trap 'rm -f -- "$DEPLOYING_MARK"' EXIT
if [[ -d "$PROXY_CONF_DIR" ]]; then
    : >"$DEPLOYING_MARK"
fi

CURRENT="$(cat "$CURRENT_FILE" 2>/dev/null || true)"
if [[ -n "$CURRENT" ]] && ! is_sha "$CURRENT"; then
    log 'ERROR invalid current_version state'
    exit 1
fi

# Keep Docker Compose anchored at DEPLOY_DIR so relative paths resolve there.
compose() {
    IMAGE_TAG="$TARGET_TAG" docker compose --project-directory "$DEPLOY_DIR" \
        -f "$COMPOSE_FILE" "$@"
}

fetch_bundle() {
    local sha="$1" dir="$DEPLOY_DIR/releases/$1" cid status
    docker pull --quiet "$IMAGE_PREFIX-infra:$sha" >/dev/null || return 1
    mkdir -p "$dir" || return 1
    cid="$(docker create "$IMAGE_PREFIX-infra:$sha" bundle)" || return 1
    docker cp "$cid:/bundle/docker-compose.yml" "$dir/docker-compose.yml" >/dev/null
    status=$?
    # SYS12: the entry proxy configuration (bundles of earlier versions do not carry it)
    if (( status == 0 )) && docker cp "$cid:/bundle/proxy" "$dir/" >/dev/null 2>&1; then
        chmod -R u=rwX,go=rX "$dir/proxy"
    fi
    docker rm "$cid" >/dev/null || true
    return "$status"
}

# SYS12: activate the proxy configuration of a version and check it before any change.
install_proxy_config() {
    local src="$DEPLOY_DIR/releases/$1/proxy/nginx" file
    [[ -f "$src/proxy.conf" ]] || return 0
    mkdir -p "$PROXY_CONF_DIR" && chmod 755 "$PROXY_CONF_DIR" || return 1
    : >"$DEPLOYING_MARK" || return 1
    for file in "$src"/*; do
        install -m 644 "$file" "$PROXY_CONF_DIR/.${file##*/}.new" || return 1
        mv -f "$PROXY_CONF_DIR/.${file##*/}.new" "$PROXY_CONF_DIR/${file##*/}" || return 1
    done
    # Checked on the proxy image with the proxy mounts, without a network (the name of the
    # replicas is given a placeholder address, since they may not exist yet)
    local config image
    local -a mounts
    config="$(compose config --format json)" || return 1
    image="$(jq -r .services.proxy.image <<<"$config")"
    mapfile -t mounts < <(jq -r '.services.proxy.volumes[] | "--volume=\(.source):\(.target):ro"' <<<"$config")
    docker run --rm --network none --add-host frontend:127.0.0.1 "${mounts[@]}" \
        --entrypoint nginx "$image" -t -q -c /etc/nginx/laprizza/proxy.conf
}

# A reload is graceful (requests in progress finish) and resolves the replicas again.
reload_proxy() {
    [[ -n "$(compose ps -q proxy)" ]] || return 0
    compose exec -T proxy sh -c 'kill -HUP "$(cat /tmp/nginx.pid)"' || return 1
    sleep 2
}

# SYS12: replace the SPA replicas without interrupting the service. The new replicas start
# next to the running ones; once they are healthy the proxy balances over both sets, then the
# old replicas stop (Nginx finishes the requests in progress) and the proxy drops them.
wait_healthy() {
    local deadline=$((SECONDS + WAIT_TIMEOUT)) id status
    for id in "$@"; do
        while :; do
            status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$id")" || return 1
            [[ "$status" == healthy ]] && break
            (( SECONDS < deadline )) || return 1
            sleep 2
        done
    done
}

roll_frontend() {
    local -a old new
    local want
    mapfile -t old < <(compose ps -a -q frontend)
    if (( ${#old[@]} == 0 )); then
        compose up -d --no-build --pull never --no-deps --wait --wait-timeout "$WAIT_TIMEOUT" frontend
        return
    fi
    want="$(compose config --format json | jq -r '.services.frontend.deploy.replicas // 1')"
    compose up -d --no-build --pull never --no-deps --no-recreate \
        --scale "frontend=$(( ${#old[@]} + want ))" frontend || return 1
    mapfile -t new < <(compose ps -a -q frontend | grep -Fvx -f <(printf '%s\n' "${old[@]}"))
    # Only the new replicas are awaited. If they never become healthy they are removed and the
    # running replicas, which the proxy never stopped using, keep serving.
    if ! wait_healthy "${new[@]}"; then
        docker rm -f "${new[@]}" >/dev/null
        return 1
    fi
    reload_proxy || return 1
    docker stop -t 10 "${old[@]}" >/dev/null || return 1
    reload_proxy || return 1
    docker rm "${old[@]}" >/dev/null
}

start_version() {
    local sha="$1"
    TARGET_TAG="$sha"
    fetch_bundle "$sha" || return 1
    cp "$DEPLOY_DIR/releases/$sha/docker-compose.yml" "$COMPOSE_FILE" || return 1
    compose config --quiet || return 1

    # Pull all required immutable SHA-tagged application images before changing containers.
    local service image
    for service in backend frontend planning; do
        if grep -Fxq "$service" <<<"$(compose config --services)"; then
            case "$service" in
                backend) image="$IMAGE_PREFIX-backend:$sha" ;;
                frontend) image="$IMAGE_PREFIX-frontend:$sha" ;;
                planning) image="$IMAGE_PREFIX-planning-service:$sha" ;;
            esac
            docker pull --quiet "$image" >/dev/null || return 1
        fi
    done
    # Fixed-version images (MongoDB, entry proxy) are pulled only when missing, never upgraded here.
    for image in $(compose config --images); do
        docker image inspect "$image" >/dev/null 2>&1 || docker pull --quiet "$image" >/dev/null || return 1
    done
    install_proxy_config "$sha" || return 1

    # Database, back end and planning service
    local -a others
    mapfile -t others < <(compose config --services | grep -Fvx -e frontend -e proxy)
    compose up -d --no-build --pull never --wait --wait-timeout "$WAIT_TIMEOUT" "${others[@]}" || return 1
    if grep -Fxq proxy <<<"$(compose config --services)"; then
        roll_frontend || return 1
        compose up -d --no-build --pull never --no-deps --wait --wait-timeout "$WAIT_TIMEOUT" proxy || return 1
        reload_proxy
    else
        # Rolling back to a version without the entry proxy: its frontend publishes the port again
        local project
        project="$(compose config --format json | jq -r .name)"
        docker ps -aq --filter "label=com.docker.compose.project=$project" \
            --filter label=com.docker.compose.service=proxy | xargs -r docker rm -f >/dev/null || return 1
        compose up -d --no-build --pull never --no-deps --wait --wait-timeout "$WAIT_TIMEOUT" frontend
    fi
}

smoke_tests() {
    local output entry=frontend
    # SYS12: the entry point is the proxy; versions before it published the frontend
    grep -Fxq proxy <<<"$(compose config --services)" && entry=proxy
    output="$(compose exec -T "$entry" wget -qO- http://127.0.0.1:8080/api/health)" || return 1
    grep -q '"status":"OK"' <<<"$output" || return 1
    compose exec -T "$entry" wget -qO /dev/null http://127.0.0.1:8080/ || return 1
    compose exec -T "$entry" wget -qO /dev/null http://127.0.0.1:8080/management/kitchen || return 1
}

save_failure_logs() {
    local sha="$1" file="$DEPLOY_DIR/releases/$1/failure.log"
    mkdir -p "$(dirname "$file")"
    {
        printf '# Failed deployment %s at %s\n' "$sha" "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
        compose ps -a || true
        compose logs --no-color --tail 200 || true
    } >"$file" 2>&1
    chmod 600 "$file"
    log "LOGS $file"
}

cleanup() {
    local dir sha failed_sha
    failed_sha="$(cat "$FAILED_FILE" 2>/dev/null || true)"
    # Keep active and failed-version evidence; remove only older successful bundles.
    mapfile -t dirs < <(find "$DEPLOY_DIR/releases" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' 2>/dev/null | sort -nr | cut -d' ' -f2-)
    local kept=0
    for dir in "${dirs[@]}"; do
        sha="${dir##*/}"
        if [[ "$sha" == "$TARGET" || "$sha" == "$CURRENT" || "$sha" == "$failed_sha" ]] || (( kept < KEEP_RELEASES )); then
            kept=$((kept + 1))
            continue
        fi
        rm -rf -- "$dir"
    done
    if [[ "$PRUNE_IMAGES" == 'true' ]]; then
        docker image prune -f >/dev/null 2>&1 || true
    fi
}

if [[ "$TARGET" == "$CURRENT" ]]; then
    TARGET_TAG="$CURRENT"
    if smoke_tests; then
        log "CHECK_OK $CURRENT"
        exit 0
    fi
    log "CHECK_FAILED $CURRENT"
    exit 1
fi

log "START $TARGET (previous: ${CURRENT:-none})"
if start_version "$TARGET" && smoke_tests; then
    printf '%s\n' "$TARGET" >"$CURRENT_FILE.tmp"
    mv -f "$CURRENT_FILE.tmp" "$CURRENT_FILE"
    rm -f "$FAILED_FILE"
    log "SUCCESS $TARGET"
    cleanup
    exit 0
fi

printf '%s\n' "$TARGET" >"$FAILED_FILE"
log "FAILED $TARGET"
save_failure_logs "$TARGET"

if [[ -n "$CURRENT" && "$CURRENT" != "$TARGET" ]]; then
    if start_version "$CURRENT" && smoke_tests; then
        log "RESTORED $CURRENT"
    else
        log "RESTORE_FAILED $CURRENT"
    fi
fi
exit 1
