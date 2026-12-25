#!/usr/bin/env bash
# Removes the whole deployment, so it stops costing anything: the Azure resource group and
# everything in it, and the MongoDB Atlas project of the database (when signed in to Atlas).
# Asks for the resource group name before deleting.
#
# Key Vault has purge protection: the vault stays soft-deleted for 7 days and its name cannot be
# reused meanwhile. Backups under the immutability policy are kept until it expires, so the
# storage account (and the group) may only finish deleting after that.
set -euo pipefail
RESOURCE_GROUP=${RESOURCE_GROUP:-rg-laprizza}
ATLAS_PROJECT=${ATLAS_PROJECT:-laprizza}
ATLAS_CLUSTER=${ATLAS_CLUSTER:-laprizza}

az group show -n "$RESOURCE_GROUP" -o none 2>/dev/null || { echo "$RESOURCE_GROUP does not exist"; exit 0; }
az resource list -g "$RESOURCE_GROUP" --query '[].{type:type, name:name}' -o table
read -r -p "Type the resource group name to delete everything above: " answer
[[ "$answer" == "$RESOURCE_GROUP" ]] || { echo "cancelled"; exit 1; }
az group delete -n "$RESOURCE_GROUP" --yes --no-wait
echo "Deletion of $RESOURCE_GROUP started (az group show -n $RESOURCE_GROUP to follow it)."

if command -v atlas >/dev/null && atlas auth whoami >/dev/null 2>&1; then
  project=$(atlas projects list --limit 500 -o json | jq -r --arg n "$ATLAS_PROJECT" '.results[]? | select(.name == $n) | .id' | head -1)
  if [[ "$project" =~ ^[0-9a-f]{24}$ ]]; then   # never the CLI's default project
    atlas clusters delete "$ATLAS_CLUSTER" --projectId "$project" --force >/dev/null 2>&1 || true
    # A project can only be deleted once it has no clusters
    while atlas clusters describe "$ATLAS_CLUSTER" --projectId "$project" -o json >/dev/null 2>&1; do sleep 10; done
    atlas projects delete "$project" --force >/dev/null
    echo "Atlas project $ATLAS_PROJECT deleted."
  fi
else
  echo "Not signed in to Atlas: delete the $ATLAS_PROJECT project at cloud.mongodb.com." >&2
fi
