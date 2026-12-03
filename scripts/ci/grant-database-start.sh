#!/usr/bin/env bash
# One-time grant that lets the application start the environment's PostgreSQL server: the Start database button.
#
# Usage: scripts/ci/grant-database-start.sh [--dry-run]
#
# It creates, idempotently:
#   1. the custom role "Northstar 112 Database Starter" (scripts/ci/database-starter-role.json), assignable in the
#      environment's resource group. It reads a PostgreSQL flexible server and starts it; it cannot stop, restart, change or
#      delete the server and it reads no data;
#   2. that role for the application's system-assigned managed identity, on the database server the application's own
#      DATABASE_SERVER_ID names and nowhere else. That setting arrives with the version of the application that has the button,
#      so this runs after that version has been deployed.
#
# Why a person runs it and the pipeline does not: the pipeline's identity may only assign the roles infra/main.bicep names and
# cannot create role definitions (docs/cicd.md). Giving the application a power over infrastructure is a decision for the owner
# of the environment, so it is a separate step that can be read first (--dry-run). Until it has run, the button says that the
# application is not allowed to start the database, and the Start database workflow still works.
#
# Needs: `az` signed in with Owner or User Access Administrator on the environment's resource group, and AZURE_RESOURCE_GROUP in
# the environment. Run it again after the application's identity has been re-created: the identity changes with the Container
# App. --dry-run prints what it would do and changes nothing. To take the grant away, delete the role assignment it names.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=scripts/ci/lib.sh
source "$here/lib.sh"

dry_run=0
while (($# > 0)); do
  case "$1" in
    --dry-run) dry_run=1 ;;
    -h | --help)
      sed -n '2,/^set -/p' "$0" | sed '$d'
      exit 0
      ;;
    *) die "Unknown option: $1" ;;
  esac
  shift
done

run() {
  if ((dry_run)); then log "[dry-run] $*"; else "$@"; fi
}

require_env AZURE_RESOURCE_GROUP
subscription_id="$(az account show --query id --output tsv)"
scope="/subscriptions/$subscription_id/resourceGroups/$AZURE_RESOURCE_GROUP"

ensure_containerapp_extension
app="$(find_app)"
[[ -n "$app" ]] || die "No Container App tagged azd-service-name=web in $AZURE_RESOURCE_GROUP. Deploy the application first: the grant is for its identity."
principal_id="$(az containerapp show --resource-group "$AZURE_RESOURCE_GROUP" --name "$app" --query identity.principalId --output tsv)"
[[ -n "$principal_id" && "$principal_id" != "None" ]] || die "$app has no system-assigned identity."

# The server the application will try to start is the one its own setting names, not whichever the group happens to list first.
server_id="$(az containerapp show --resource-group "$AZURE_RESOURCE_GROUP" --name "$app" \
  --query "properties.template.containers[0].env[?name=='DATABASE_SERVER_ID'].value | [0]" --output tsv)"
[[ -n "$server_id" && "$server_id" != "None" ]] ||
  die "$app has no DATABASE_SERVER_ID yet. Deploy a version of the application that has the Start database button, then run this again."
az resource show --ids "$server_id" --query name --output tsv >/dev/null ||
  die "The database server $server_id does not exist, or this identity cannot see it."
database="${server_id##*/}"

# The role's name is unique in the tenant, and its ID is fixed per resource group, so a second run updates the role it made.
role_id="$(python3 -c 'import sys, uuid; print(uuid.uuid5(uuid.NAMESPACE_URL, "northstar-112/database-starter" + sys.argv[1]))' "$scope")"
body="$(python3 - "$here/database-starter-role.json" "$scope" "$AZURE_RESOURCE_GROUP" "$subscription_id" <<'PY'
import json, sys
role = json.load(open(sys.argv[1]))
role["properties"]["assignableScopes"] = [sys.argv[2]]
role["properties"]["roleName"] += " (" + sys.argv[3] + ", " + sys.argv[4][:8] + ")"
print(json.dumps(role))
PY
)"

log "Server       $database"
log "Application  $app (identity $principal_id)"
log "Role         $role_id, assignable in $AZURE_RESOURCE_GROUP"

run az rest --method put --output none \
  --url "https://management.azure.com${scope}/providers/Microsoft.Authorization/roleDefinitions/${role_id}?api-version=2022-04-01" \
  --body "$body"

assigned="$(az role assignment list --assignee "$principal_id" --scope "$server_id" --role "$role_id" --query 'length(@)' --output tsv 2>/dev/null || echo 0)"
if [[ "$assigned" != "0" ]] && ((! dry_run)); then
  log "The role is already assigned to $app on $database."
else
  # A new role definition can take a short while to be visible to the assignment, so a refusal is retried.
  attempt=1
  until run az role assignment create --assignee-object-id "$principal_id" --assignee-principal-type ServicePrincipal \
    --role "$role_id" --scope "$server_id" --output none; do
    ((attempt < 6)) || die "The role could not be assigned. Check that you may assign roles on $AZURE_RESOURCE_GROUP."
    log "The assignment was refused; the new role may not be visible yet. Trying again in 10 s ($attempt of 5)."
    attempt=$((attempt + 1))
    sleep 10
  done
fi

log
if ((dry_run)); then
  log "Dry run: nothing was changed. Without --dry-run, $app may read $database and start it, and do nothing else with it."
else
  log "Done. $app may now read $database and start it, and do nothing else with it."
  log "Azure can take a few minutes to apply the assignment. Then GET /api/database reports the state of the server while the database is stopped."
fi
