#!/usr/bin/env bash
# Database of the Azure deployment: MongoDB Atlas, free M0 cluster hosted on Azure.
#
#   infra/azure/atlas.sh setup                 project, cluster, users, Key Vault secrets
#   infra/azure/atlas.sh allow <ip>...         replace the network access list
#
# Azure DocumentDB was tried first and rejected: it does not implement collations in indexes
# ("createIndex.collation is not implemented yet"), which the back end's case-insensitive
# unique indexes need. Atlas runs MongoDB itself.
#
# Least privilege: the application user can only read and write the "laprizza" database, the
# backup user can only read it. Passwords are random, go to Atlas on standard input and to Key
# Vault, and are never printed or put on a command line.
#
# Needs: atlas (signed in with "atlas auth login"), az, jq, openssl.
set -Eeuo pipefail
umask 077

RESOURCE_GROUP=${RESOURCE_GROUP:-rg-laprizza}
PROJECT=${ATLAS_PROJECT:-laprizza}
CLUSTER=${ATLAS_CLUSTER:-laprizza}
REGION=${ATLAS_REGION:-EUROPE_WEST}   # Azure West Europe (Netherlands); the nearest Azure region with free M0 clusters
DB=laprizza

project_id() {
  atlas projects list -o json | jq -r --arg n "$PROJECT" '.results[]? | select(.name == $n) | .id' | head -1
}

vault() { az keyvault list -g "$RESOURCE_GROUP" --query '[0].name' -o tsv; }

create_user() {  # create_user <name> <role> <secret-name> <host>
  local name=$1 role=$2 secret=$3 host=$4 password
  password=$(openssl rand -hex 24)
  atlas api databaseUsers deleteDatabaseUser --groupId "$PROJECT_ID" --databaseName admin --username "$name" >/dev/null 2>&1 || true
  jq -n --arg u "$name" --arg p "$password" --arg r "$role" --arg db "$DB" --arg c "$CLUSTER" \
    '{databaseName: "admin", username: $u, password: $p,
      roles: [{roleName: $r, databaseName: $db}],
      scopes: [{name: $c, type: "CLUSTER"}]}' \
    | atlas api databaseUsers createDatabaseUser --groupId "$PROJECT_ID" --file - >/dev/null
  # retryWrites is on by default for Atlas replica sets; w=majority for durable writes
  printf 'mongodb+srv://%s:%s@%s/%s?retryWrites=true&w=majority&appName=%s' \
    "$name" "$password" "$host" "$DB" "$name" \
    | az keyvault secret set --vault-name "$VAULT" -n "$secret" --file /dev/stdin --content-type text/plain -o none
  echo "user $name ($role@$DB) -> Key Vault secret $secret"
}

case "${1:-}" in
  setup)
    atlas auth whoami >/dev/null 2>&1 || { echo "run 'atlas auth login' first" >&2; exit 1; }
    VAULT=$(vault); [[ -n "$VAULT" ]] || { echo "deploy the platform first (deploy.sh)" >&2; exit 1; }

    PROJECT_ID=$(project_id)
    if [[ -z "$PROJECT_ID" ]]; then
      atlas projects create "$PROJECT" -o none >/dev/null
      PROJECT_ID=$(project_id)
    fi
    echo "project $PROJECT ($PROJECT_ID)"

    if ! atlas clusters describe "$CLUSTER" --projectId "$PROJECT_ID" -o json >/dev/null 2>&1; then
      atlas clusters create "$CLUSTER" --projectId "$PROJECT_ID" --provider AZURE --region "$REGION" \
        --tier M0 --tag application=laprizza -o json >/dev/null
    fi
    atlas clusters watch "$CLUSTER" --projectId "$PROJECT_ID" >/dev/null
    HOST=$(atlas clusters describe "$CLUSTER" --projectId "$PROJECT_ID" -o json \
      | jq -r '.connectionStrings.standardSrv' | sed 's#^mongodb+srv://##')
    echo "cluster $CLUSTER ready: $HOST"

    create_user laprizza-app readWrite mongodb-uri "$HOST"
    create_user laprizza-backup read mongodb-backup-uri "$HOST"
    ;;
  allow)
    shift
    (( $# > 0 )) || { echo "usage: $0 allow <ip>..." >&2; exit 2; }
    PROJECT_ID=$(project_id)
    # Replace the list: remove what is not wanted any more, add what is missing
    current=$(atlas accessLists list --projectId "$PROJECT_ID" -o json | jq -r '.results[]?.ipAddress // empty')
    for ip in $current; do
      grep -qx "$ip" <<<"$(printf '%s\n' "$@")" || atlas accessLists delete "$ip" --projectId "$PROJECT_ID" --force >/dev/null
    done
    printf '%s\n' "$@" | jq -R '{ipAddress: ., comment: "Container Apps egress"}' | jq -s . \
      | atlas api projectIpAccessList createAccessListEntry --groupId "$PROJECT_ID" --file - >/dev/null
    echo "access list: $# addresses"
    ;;
  *)
    echo "usage: $0 setup | allow <ip>..." >&2
    exit 2
    ;;
esac
