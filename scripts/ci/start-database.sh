#!/usr/bin/env bash
# Starts the environment's PostgreSQL server when it is stopped, then waits until the application can save calls again.
#
# Usage: scripts/ci/start-database.sh
#
# Required environment: AZURE_RESOURCE_GROUP, and an Azure CLI session that may start the server (Contributor on the group).
# Optional environment: APP_WAIT_SECONDS (how long to wait for the application, default 180),
#                       APP_URL (the address to check instead of the Container App's own ingress).
#
# The tenant's governance automation stops the server every night at about 23:05 UTC. The application stays up while it is
# stopped, but everything that saves or reads a call answers 503 (README, "When the database is stopped"). When the server is
# back the application reconnects by itself, with a back-off of 2 seconds doubling to 30, so nothing is redeployed or restarted.
#
# Once the server is Ready the script polls GET /api/health until it reports the database as ok. That is stricter than
# smoke-test.sh, which accepts a stopped database as a supported state. When the ingress is internal-only the runner cannot
# reach the application, and the state of the server is the only evidence; the script says so. Works with the bash 3.2 that
# ships with macOS.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=scripts/ci/lib.sh
source "$here/lib.sh"

require_env AZURE_RESOURCE_GROUP
wait_seconds="${APP_WAIT_SECONDS:-180}"
[[ "$wait_seconds" =~ ^[0-9]+$ ]] || die "APP_WAIT_SECONDS must be a whole number of seconds."

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# database_state FILE: prints database.status from a GET /api/health body, or "unknown" when it is absent or not JSON.
database_state() {
  python3 - "$1" <<'PY'
import json, sys
try:
    print(json.load(open(sys.argv[1]))["database"]["status"])
except Exception:
    print("unknown")
PY
}

database="$(find_database)"
[[ -n "$database" ]] || die "No PostgreSQL server found in $AZURE_RESOURCE_GROUP (or it is not visible to this identity)."
before="$(az postgres flexible-server show --resource-group "$AZURE_RESOURCE_GROUP" --name "$database" --query state --output tsv)"

started=$SECONDS
ensure_database_running
log "PostgreSQL server $database: $before -> Ready after $((SECONDS - started)) s."
ready_at=$SECONDS
summary "### Database"
summary ""
summary "| | |"
summary "|---|---|"
summary "| Server | \`$database\` |"
summary "| State before | $before |"
summary "| State now | Ready |"

# Where is the application? An internal-only ingress cannot be reached from a runner.
url="${APP_URL:-}"
url="${url%/}"
reason=""
app=""
if [[ -z "$url" ]]; then
  ensure_containerapp_extension
  app="$(find_app)"
  if [[ -z "$app" ]]; then
    reason="No Container App tagged azd-service-name=web in $AZURE_RESOURCE_GROUP, so there is no application to check."
  elif [[ "$(az containerapp show --resource-group "$AZURE_RESOURCE_GROUP" --name "$app" --query 'properties.configuration.ingress.external' --output tsv)" == "true" ]]; then
    url="https://$(az containerapp show --resource-group "$AZURE_RESOURCE_GROUP" --name "$app" --query 'properties.configuration.ingress.fqdn' --output tsv)"
  else
    reason="The ingress of $app is internal-only, so this runner cannot reach it; the state of the server is the only evidence."
  fi
fi
if [[ -z "$url" ]]; then
  log "$reason"
  summary "| Application | not checked: $reason |"
  exit 0
fi

log "Waiting up to $wait_seconds s for $url/api/health to report the database as ok."
deadline=$((SECONDS + wait_seconds))
while true; do
  : >"$work/health"
  code="$(curl --silent --max-time 20 --output "$work/health" --write-out '%{http_code}' "$url/api/health" 2>/dev/null || true)"
  code="${code:-000}"
  state="$(database_state "$work/health")"
  if [[ "$code" == "200" && "$state" == "ok" ]]; then break; fi
  log "  $url/api/health: HTTP $code, database $state"
  if ((SECONDS >= deadline)); then
    summary "| Application | $url did not report the database as ok within $wait_seconds s (last answer: HTTP $code, database $state) |"
    die "$url/api/health did not report the database as ok within $wait_seconds s (last answer: HTTP $code, database $state). The server is Ready and the application retries at least every 30 s, so look at the application's logs${app:+: az containerapp logs show --resource-group $AZURE_RESOURCE_GROUP --name $app}."
  fi
  sleep 5
done
log "The application reports the database as ok, $((SECONDS - ready_at)) s after the server was ready."
summary "| Application | $url reports the database ok |"
