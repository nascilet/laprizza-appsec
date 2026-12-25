#!/usr/bin/env bash
# Deploys LaPrizza to Azure Container Apps (infra/azure/main.bicep).
#
#   infra/azure/deploy.sh            platform, database (first run), images, applications
#   infra/azure/deploy.sh --images   rebuild and roll out the images only (same as the CI workflow)
#
# Deploys only committed code: every image is tagged with its commit and can be traced back to
# it (ALLOW_DIRTY=1 overrides this for a trial run, and the tag then says "-dirty").
#
# Needs: az (signed in), atlas (signed in, first run only), docker, git, jq, openssl, node.
# Settings: RESOURCE_GROUP, LOCATION,
# GITHUB_REPOSITORY (owner/name, enables the OIDC identity for .github/workflows/deploy-azure.yml),
# ALLOWED_CLIENT_CIDRS (comma-separated allowlist; empty = open), MIN_REPLICAS, BUDGET_AMOUNT.
#
# Secrets are generated once, kept only in Key Vault and read back on later runs. They go to
# ARM in a parameters file readable only by this user, removed on exit, never on a command line.
set -Eeuo pipefail
umask 077

RESOURCE_GROUP=${RESOURCE_GROUP:-rg-laprizza}
LOCATION=${LOCATION:-francecentral}
GITHUB_REPOSITORY=${GITHUB_REPOSITORY:-}
ALLOWED_CLIENT_CIDRS=${ALLOWED_CLIENT_CIDRS:-}
MIN_REPLICAS=${MIN_REPLICAS:-0}
BUDGET_AMOUNT=${BUDGET_AMOUNT:-30}
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
if ! git -C "$ROOT" diff --quiet HEAD -- || [[ -n "$(git -C "$ROOT" ls-files --others --exclude-standard)" ]]; then
  [[ "${ALLOW_DIRTY:-0}" == 1 ]] || { echo "uncommitted changes: commit them first (or ALLOW_DIRTY=1)" >&2; exit 1; }
  DIRTY=-dirty
fi
TAG="$(git -C "$ROOT" rev-parse --short=12 HEAD)${DIRTY:-}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

log() { printf '\n== %s\n' "$*"; }

SECRET_NAMES=(jwt-secret backend-service-token planning-service-token backup-passphrase
  smtp-user smtp-password
  bootstrap-administrator-password bootstrap-manager-password bootstrap-staff-password
  bootstrap-customer-password bootstrap-manager-customer-password)

# A new random value, or the one already in Key Vault
secret() {
  local name=$1 value=""
  if [[ -n "${VAULT:-}" ]]; then
    value=$(az keyvault secret show --vault-name "$VAULT" -n "$name" --query value -o tsv 2>/dev/null || true)
  fi
  if [[ -z "$value" ]]; then
    case "$name" in
      bootstrap-*) value="$(openssl rand -base64 24 | tr -d '/+=\n' | cut -c1-24)" ;;
      # A throwaway Ethereal inbox (nodemailer's test SMTP: messages are captured, never delivered)
      smtp-user|smtp-password)
        value=$(jq -r "if \"$name\" == \"smtp-user\" then .user else .pass end" <<<"$ETHEREAL") ;;
      *) value="$(openssl rand -hex 32)" ;;
    esac
  fi
  printf '%s' "$value"
}

# First day of the month the budget started (it cannot move afterwards)
budget_start() {
  az consumption budget show --budget-name budget-laprizza -g "$RESOURCE_GROUP" \
    --query 'timePeriod.startDate' -o tsv 2>/dev/null | cut -c1-10 | grep . || date -u +%Y-%m-01
}

write_parameters() {  # write_parameters <deployApps> <images-json> <egress-ips-json>
  local file="$WORK/parameters.json"
  jq -n \
    --argjson deployApps "$1" --argjson images "$2" --argjson egress "$3" \
    --arg deployer "$DEPLOYER" --arg repo "$GITHUB_REPOSITORY" --arg start "$BUDGET_START" \
    --argjson minReplicas "$MIN_REPLICAS" --argjson budget "$BUDGET_AMOUNT" \
    --argjson cidrs "$(jq -cn --arg c "$ALLOWED_CLIENT_CIDRS" '$c | split(",") | map(select(length > 0))')" \
    --rawfile secrets "$WORK/secrets.json" '
    ($secrets | fromjson) as $s | {
      "$schema": "https://schema.management.azure.com/schemas/2019-04-01/deploymentParameters.json#",
      contentVersion: "1.0.0.0",
      parameters: ({
        deployApps: $deployApps, images: $images, egressIps: $egress,
        deployerPrincipalId: $deployer, githubRepository: $repo, budgetStartDate: $start,
        minReplicas: $minReplicas, budgetAmount: $budget, allowedClientCidrs: $cidrs,
        jwtSecret: $s["jwt-secret"],
        backendServiceToken: $s["backend-service-token"], planningServiceToken: $s["planning-service-token"],
        backupPassphrase: $s["backup-passphrase"],
        smtpUser: $s["smtp-user"], smtpPassword: $s["smtp-password"],
        bootstrapPasswords: {
          administrator: $s["bootstrap-administrator-password"], manager: $s["bootstrap-manager-password"],
          staff: $s["bootstrap-staff-password"], customer: $s["bootstrap-customer-password"],
          managerCustomer: $s["bootstrap-manager-customer-password"]
        }
      } | with_entries(.value = {value: .value}))
    }' > "$file"
  echo "$file"
}

deploy() {  # deploy <name> <parameters-file>
  az deployment group create -g "$RESOURCE_GROUP" -n "$1" -f "$HERE/main.bicep" -p @"$2" \
    --query properties.outputs -o json > "$WORK/outputs.json"
}
output() { jq -r ".$1.value" "$WORK/outputs.json"; }

build_and_push() {
  local registry=$1 name context dockerfile ref
  az acr login -n "${registry%%.*}" >/dev/null
  declare -gA IMAGE_REFS=()
  for name in backend frontend planning proxy backup; do
    case "$name" in
      backend)  context="$ROOT/backend";          dockerfile="$context/Dockerfile" ;;
      frontend) context="$ROOT/frontend";         dockerfile="$context/Dockerfile" ;;
      planning) context="$ROOT/planning-service"; dockerfile="$context/Dockerfile" ;;
      proxy)    context="$ROOT/infra";            dockerfile="$HERE/proxy/Dockerfile" ;;
      backup)   context="$ROOT/infra";            dockerfile="$HERE/backup/Dockerfile" ;;
    esac
    log "image $name"
    docker build --pull -q -f "$dockerfile" -t "$registry/laprizza-$name:$TAG" "$context" >/dev/null
    docker push -q "$registry/laprizza-$name:$TAG" >/dev/null
    # Deployed by digest: the running image is exactly the one built and scanned here
    ref=$(docker inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$registry/laprizza-$name:$TAG" \
      | grep "^$registry/laprizza-$name@" | head -1)
    [[ -n "$ref" ]] || { echo "no digest for $name" >&2; exit 1; }
    IMAGE_REFS[$name]=$ref
    echo "   $ref"
  done
  jq -n --arg b "${IMAGE_REFS[backend]}" --arg f "${IMAGE_REFS[frontend]}" --arg p "${IMAGE_REFS[planning]}" \
    --arg x "${IMAGE_REFS[proxy]}" --arg k "${IMAGE_REFS[backup]}" \
    '{backend: $b, frontend: $f, planning: $p, proxy: $x, backup: $k}' > "$WORK/images.json"
}

# ------------------------------------------------------------------------------------------
az account show --query name -o tsv >/dev/null || { echo "run 'az login' first" >&2; exit 1; }
DEPLOYER=$(az ad signed-in-user show --query id -o tsv)
az group create -n "$RESOURCE_GROUP" -l "$LOCATION" --tags application=laprizza -o none
VAULT=$(az keyvault list -g "$RESOURCE_GROUP" --query '[0].name' -o tsv 2>/dev/null || true)
BUDGET_START=$(budget_start)

log "secrets (Key Vault: ${VAULT:-new})"
# The SMTP user and password must come from the same Ethereal account, created once here
if [[ -z "${VAULT:-}" ]] || ! az keyvault secret show --vault-name "$VAULT" -n smtp-user -o none 2>/dev/null; then
  ETHEREAL=$(cd "$ROOT/backend" && node -e \
    'require("nodemailer").createTestAccount().then(a => console.log(JSON.stringify({user: a.user, pass: a.pass})))')
  export ETHEREAL
fi
{
  printf '{'
  sep=""
  for name in "${SECRET_NAMES[@]}"; do
    printf '%s"%s":%s' "$sep" "$name" "$(secret "$name" | jq -Rs .)"
    sep=","
  done
  printf '}'
} > "$WORK/secrets.json"

egress_ips() {
  az containerapp show -g "$RESOURCE_GROUP" -n laprizza-backend --query 'sort(properties.outboundIpAddresses)' -o json 2>/dev/null || echo '[]'
}

if [[ "${1:-}" != "--images" ]]; then
  log "phase 1: platform (registry, Key Vault, storage, environment, alerts, budget)"
  deploy laprizza-platform "$(write_parameters false '{}' "$(egress_ips)")"
  VAULT=$(az keyvault list -g "$RESOURCE_GROUP" --query '[0].name' -o tsv)
fi

# The database is created once; its two connection strings (application and read-only backup
# user) are written to Key Vault by atlas.sh
if ! az keyvault secret show --vault-name "$VAULT" -n mongodb-backup-uri -o none 2>/dev/null; then
  log "database: MongoDB Atlas (first run)"
  "$HERE/atlas.sh" setup
fi
REGISTRY=$(az acr list -g "$RESOURCE_GROUP" --query '[0].loginServer' -o tsv)

log "images ($TAG)"
build_and_push "$REGISTRY"

# The database access list and the backups storage admit only the environment's egress
# addresses. They are known once the apps exist: the access list is set before the new
# revisions start whenever they are, and both are corrected if the apps' deployment changed them
allow_database() {  # allow_database <ips-json>; atlas.sh changes only what differs
  local ips
  mapfile -t ips < <(jq -r '.[]' <<<"$1")
  (( ${#ips[@]} > 0 )) && "$HERE/atlas.sh" allow "${ips[@]}"
}
EGRESS=$(egress_ips)
allow_database "$EGRESS"

log "phase 2: applications and backup job"
deploy laprizza-apps "$(write_parameters true "$(cat "$WORK/images.json")" "$EGRESS")"

NEW_EGRESS=$(egress_ips)
if [[ "$EGRESS" != "$NEW_EGRESS" ]]; then
  log "phase 3: network rules for $(jq length <<<"$NEW_EGRESS") egress addresses"
  deploy laprizza-network "$(write_parameters true "$(cat "$WORK/images.json")" "$NEW_EGRESS")"
  allow_database "$NEW_EGRESS"
  az containerapp revision restart -g "$RESOURCE_GROUP" -n laprizza-backend \
    --revision "$(az containerapp show -g "$RESOURCE_GROUP" -n laprizza-backend --query properties.latestRevisionName -o tsv)" -o none
fi

URL=$(output publicUrl)
log "health check $URL/api/health (an idle deployment needs about a minute to wake up)"
for _ in $(seq 1 20); do
  if grep -q '"status":"OK"' <<<"$(curl -fsS --max-time 150 "$URL/api/health" 2>/dev/null || true)"; then
    echo "LaPrizza is up: $URL"
    exit 0
  fi
  sleep 10
done
echo "the application did not answer in time; see: az containerapp logs show -g $RESOURCE_GROUP -n laprizza-backend" >&2
exit 1
