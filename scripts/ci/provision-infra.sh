#!/usr/bin/env bash
# Plans and applies infra/main.bicep to the resource group of an environment.
#
# Usage: scripts/ci/provision-infra.sh [--what-if] [--allow-new-resources]
#
#   --what-if              show the plan and stop
#   --allow-new-resources  accept a plan that creates top-level resources in an environment that already exists
#
# Required environment: AZURE_RESOURCE_GROUP, AZURE_ENV_NAME, AZURE_LOCATION, AZURE_AI_SERVICES_LOCATION and
# PUBLIC_DEMO_INGRESS (true or false; an empty value would silently make the ingress internal-only).
# Optional environment: FABRIC_WORKSPACE_ID, FABRIC_REPORT_ID, FABRIC_TENANT_ID, SERVICE_WEB_IMAGE_NAME and
# DATABASE_ADMIN_PASSWORD (explicit value, used to rotate the password).
#
# What it keeps safe:
#   * the image the Container App runs now is passed back to the template (an empty containerImage would reset the
#     app to the public bootstrap image), unless SERVICE_WEB_IMAGE_NAME says otherwise;
#   * the database password is not stored in GitHub: it is read from the Container App's own database-url secret, and
#     only generated when the environment is created;
#   * the PostgreSQL server is started first, because neither a what-if nor a deployment works while it is stopped;
#   * the plan is requested as resource IDs only, so no secret-bearing payload is ever downloaded or printed;
#   * a plan that would create a second PostgreSQL server, registry, app, etc. beside an existing environment
#     (for example after a naming change) is refused.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
# shellcheck source=scripts/ci/lib.sh
source "$here/lib.sh"

what_if_only=0
allow_new=0
while (($# > 0)); do
  case "$1" in
    --what-if) what_if_only=1 ;;
    --allow-new-resources) allow_new=1 ;;
    -h | --help)
      sed -n '2,/^set -/p' "$0" | sed '$d'
      exit 0
      ;;
    *) die "Unknown option: $1" ;;
  esac
  shift
done

require_env AZURE_RESOURCE_GROUP AZURE_ENV_NAME AZURE_LOCATION AZURE_AI_SERVICES_LOCATION
case "${PUBLIC_DEMO_INGRESS:-}" in
  true | false) ;;
  *) die "PUBLIC_DEMO_INGRESS must be 'true' or 'false' (it decides whether the demonstration is reachable from the internet); it is '${PUBLIC_DEMO_INGRESS:-}'." ;;
esac

az group show --name "$AZURE_RESOURCE_GROUP" --query name --output tsv >/dev/null ||
  die "Resource group $AZURE_RESOURCE_GROUP does not exist or is not visible to this identity. Create it first, for example: az group create --name $AZURE_RESOURCE_GROUP --location $AZURE_LOCATION"
ensure_containerapp_extension

app="$(find_app)"
bootstrap_image='mcr.microsoft.com/azuredocs/containerapps-helloworld:latest'

if [[ -z "${SERVICE_WEB_IMAGE_NAME:-}" && -n "$app" ]]; then
  current_image="$(az containerapp show --resource-group "$AZURE_RESOURCE_GROUP" --name "$app" \
    --query 'properties.template.containers[0].image' --output tsv)"
  if [[ "$current_image" != "$bootstrap_image" ]]; then SERVICE_WEB_IMAGE_NAME="$current_image"; fi
fi
export SERVICE_WEB_IMAGE_NAME="${SERVICE_WEB_IMAGE_NAME:-}"
log "Container image carried through this deployment: ${SERVICE_WEB_IMAGE_NAME:-<public bootstrap image>}"

password_source="the DATABASE_ADMIN_PASSWORD secret"
if [[ -z "${DATABASE_ADMIN_PASSWORD:-}" && -n "$app" ]]; then
  existing_url="$(az containerapp secret show --resource-group "$AZURE_RESOURCE_GROUP" --name "$app" \
    --secret-name database-url --query value --output tsv 2>/dev/null || true)"
  if [[ -n "$existing_url" ]]; then
    mask "$existing_url"
    DATABASE_ADMIN_PASSWORD="$(printf '%s' "$existing_url" | python3 -c \
      'import sys, urllib.parse; print(urllib.parse.unquote(urllib.parse.urlsplit(sys.stdin.read().strip()).password or ""))')"
    password_source="the existing database-url secret of the Container App"
  fi
fi
if [[ -z "${DATABASE_ADMIN_PASSWORD:-}" ]]; then
  DATABASE_ADMIN_PASSWORD="$(openssl rand -base64 36 | tr -d '\n=+/')Aa1-"
  password_source="a newly generated password (first provisioning; it lives only in Azure)"
fi
mask "$DATABASE_ADMIN_PASSWORD"
export DATABASE_ADMIN_PASSWORD
log "Database administrator password source: $password_source"

export AZURE_ENV_NAME AZURE_LOCATION AZURE_AI_SERVICES_LOCATION PUBLIC_DEMO_INGRESS
export FABRIC_WORKSPACE_ID="${FABRIC_WORKSPACE_ID:-}" FABRIC_REPORT_ID="${FABRIC_REPORT_ID:-}" FABRIC_TENANT_ID="${FABRIC_TENANT_ID:-}"

ensure_database_running

umask 077
plan_file="$(mktemp)"
trap 'rm -f "$plan_file"' EXIT

log "Planning $AZURE_RESOURCE_GROUP (environment $AZURE_ENV_NAME)"
az deployment group what-if --resource-group "$AZURE_RESOURCE_GROUP" \
  --template-file "$repo/infra/main.bicep" --parameters "$repo/infra/env.bicepparam" \
  --result-format ResourceIdOnly --no-pretty-print --only-show-errors --output json >"$plan_file"

set +e
plan_report="$(python3 - "$plan_file" "$([[ -n "$app" ]] && echo 1 || echo 0)" "$allow_new" <<'PY'
import collections, json, sys

plan = json.load(open(sys.argv[1]))
established = sys.argv[2] == "1"
allow_new = sys.argv[3] == "1"
# Creating one of these beside an existing environment means a name changed: a second, empty copy would appear.
protected = {t.lower() for t in (
    "Microsoft.DBforPostgreSQL/flexibleServers", "Microsoft.ContainerRegistry/registries", "Microsoft.App/managedEnvironments",
    "Microsoft.App/containerApps", "Microsoft.CognitiveServices/accounts", "Microsoft.Maps/accounts",
    "Microsoft.OperationalInsights/workspaces")}

counts = collections.Counter()
rows, violations = [], []
for change in plan.get("changes", []):
    kind = change["changeType"]
    counts[kind] += 1
    # Role assignments and child resources carry their scope in front: only the last /providers/ segment is the resource.
    parts = change["resourceId"].rsplit("/providers/", 1)[-1].split("/")
    resource_type = "/".join(parts[:2])
    name = "/".join(parts[2:])
    rows.append((kind, resource_type, name))
    if kind in ("Create", "Delete") and established and len(parts) == 3 and resource_type.lower() in protected:
        violations.append(f"{kind} {resource_type} {name}")

print("### Infrastructure plan")
print()
print("Changes: " + ", ".join(f"{n} {k}" for k, n in sorted(counts.items())) if counts else "No changes.")
print()
print("| Change | Resource type | Name |")
print("|---|---|---|")
for kind, resource_type, name in sorted(rows):
    if kind != "Ignore":
        print(f"| {kind} | {resource_type} | {name} |")
if violations and not allow_new:
    print()
    print("**Refused:** the plan creates top-level resources next to an existing environment, which normally means a name changed:")
    for violation in violations:
        print(f"- {violation}")
    print()
    print("Review the template. If this is intended, run again with `--allow-new-resources`.")
    sys.exit(3)
PY
)"
plan_status=$?
set -e
printf '%s\n' "$plan_report"
summary "$plan_report"
((plan_status == 0)) || die "The plan was refused (see above)."

if ((what_if_only)); then
  log "What-if only: nothing was deployed."
  exit 0
fi

deployment="northstar-infra-${GITHUB_RUN_ID:-manual}-${GITHUB_RUN_ATTEMPT:-1}"
log "Deploying $deployment to $AZURE_RESOURCE_GROUP"
az deployment group create --resource-group "$AZURE_RESOURCE_GROUP" --name "$deployment" \
  --template-file "$repo/infra/main.bicep" --parameters "$repo/infra/env.bicepparam" \
  --only-show-errors --output none

app="$(find_app)"
[[ -n "$app" ]] || die "The deployment finished but no Container App tagged azd-service-name=web exists in $AZURE_RESOURCE_GROUP."
output app_name "$app"
log "Infrastructure is in place. Container App: $app"
summary "Deployed \`$deployment\`; Container App \`$app\`; database password taken from $password_source."
