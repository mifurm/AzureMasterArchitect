#!/usr/bin/env bash
# Releases an image to the Container App, verifies the new revision and rolls back when it is not healthy.
#
# Usage: scripts/ci/deploy-app.sh <image-reference>
#
# Required environment: AZURE_RESOURCE_GROUP.
# Optional environment: REVISION_SUFFIX (default g<commit>-r<run>-<attempt>), ROLLOUT_TIMEOUT_SECONDS (default 600).
#
# The image is applied with `az containerapp update --image`, which creates a new revision while the current one keeps
# serving; in single-revision mode traffic moves only when the new replica is ready. Only the image changes: the
# infrastructure template is not re-applied, so a release neither needs the database to be running nor touches it.
# Afterwards the revision must report Healthy at 100% traffic and, when the ingress is external, pass
# scripts/ci/smoke-test.sh. If any of that fails the previous image is restored.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=scripts/ci/lib.sh
source "$here/lib.sh"

image="${1:-}"
[[ -n "$image" && "$image" != -* ]] || die "Usage: $0 <image-reference>"
require_env AZURE_RESOURCE_GROUP
timeout_seconds="${ROLLOUT_TIMEOUT_SECONDS:-600}"
commit="${GITHUB_SHA:-}"
commit="${commit:0:7}"
suffix="${REVISION_SUFFIX:-g${commit:-local}-r${GITHUB_RUN_NUMBER:-0}-${GITHUB_RUN_ATTEMPT:-$(date +%s)}}"
[[ "$suffix" =~ ^[a-z][a-z0-9]*(-[a-z0-9]+)*$ && ${#suffix} -le 64 ]] ||
  die "Revision suffix '$suffix' is not valid (lowercase letters, digits and single dashes; starts with a letter; at most 64 characters)."

ensure_containerapp_extension
app="$(find_app)"
[[ -n "$app" ]] || die "No Container App tagged azd-service-name=web in $AZURE_RESOURCE_GROUP. Provision the infrastructure first."

container="$(az containerapp show --resource-group "$AZURE_RESOURCE_GROUP" --name "$app" --query 'properties.template.containers[0].name' --output tsv)"
previous_image="$(az containerapp show --resource-group "$AZURE_RESOURCE_GROUP" --name "$app" --query 'properties.template.containers[0].image' --output tsv)"
external="$(az containerapp show --resource-group "$AZURE_RESOURCE_GROUP" --name "$app" --query 'properties.configuration.ingress.external' --output tsv)"
fqdn="$(az containerapp show --resource-group "$AZURE_RESOURCE_GROUP" --name "$app" --query 'properties.configuration.ingress.fqdn' --output tsv)"
bootstrap_image='mcr.microsoft.com/azuredocs/containerapps-helloworld:latest'

# revision_state NAME: prints "provisioningState healthState runningState trafficWeight".
revision_state() {
  az containerapp revision show --resource-group "$AZURE_RESOURCE_GROUP" --name "$app" --revision "$1" --output json 2>/dev/null |
    python3 -c '
import json, sys
try:
    p = json.load(sys.stdin)["properties"]
    print(p.get("provisioningState"), p.get("healthState"), p.get("runningState"), p.get("trafficWeight"))
except Exception:
    print("unknown unknown unknown 0")
'
}

# wait_for_revision NAME: returns 0 once the revision is Healthy and Running with all traffic, 1 on failure or timeout.
wait_for_revision() {
  local revision="$1" waited=0 provisioning health running traffic
  while ((waited <= timeout_seconds)); do
    read -r provisioning health running traffic <<<"$(revision_state "$revision")"
    log "  $revision: provisioning=$provisioning health=$health running=$running traffic=$traffic"
    if [[ "$provisioning" == "Failed" || "$running" == "Failed" ]]; then return 1; fi
    if [[ "$health" == "Healthy" && ("$running" == "Running" || "$running" == "RunningAtMaxScale") && "$traffic" == "100" ]]; then return 0; fi
    sleep 10
    waited=$((waited + 10))
  done
  return 1
}

# verify REVISION: the revision is healthy and, when reachable from the runner, the application answers.
verify() {
  wait_for_revision "$1" || return 1
  if [[ "$external" == "true" ]]; then
    "$here/smoke-test.sh" "https://$fqdn" --wait 120
  else
    log "The ingress is internal-only; the smoke test is skipped and the revision health is the evidence."
  fi
}

release() {
  log "Updating $app to $1 (revision suffix $2)"
  az containerapp update --resource-group "$AZURE_RESOURCE_GROUP" --name "$app" --container-name "$container" \
    --image "$1" --revision-suffix "$2" --only-show-errors --output none
}

revision="$app--$suffix"
log "Current image: $previous_image"
if release "$image" "$suffix" && verify "$revision"; then
  output revision "$revision"
  output url "https://$fqdn"
  log "Released $image as revision $revision."
  summary "### Release"
  summary ""
  summary "| | |"
  summary "|---|---|"
  summary "| Revision | \`$revision\` |"
  summary "| Image | \`$image\` |"
  summary "| Previous image | \`$previous_image\` |"
  summary "| URL | https://$fqdn |"
  exit 0
fi

log "The release of $image did not become healthy."
summary "### Release failed"
summary ""
summary "\`$image\` did not become healthy as revision \`$revision\`."
if [[ -n "$previous_image" && "$previous_image" != "$bootstrap_image" && "$previous_image" != "$image" ]]; then
  rollback_suffix="rb-${suffix}"
  rollback_suffix="${rollback_suffix:0:64}"
  rollback_suffix="${rollback_suffix%-}"
  log "Rolling back to $previous_image"
  if release "$previous_image" "$rollback_suffix" && verify "$app--$rollback_suffix"; then
    summary "Rolled back to \`$previous_image\` (revision \`$app--$rollback_suffix\`); the service is serving the previous version."
    die "The release failed and was rolled back; the previous version is serving."
  fi
  summary "**The rollback did not become healthy either. Investigate the Container App now.**"
  die "The release failed and the rollback did not become healthy."
fi
die "The release failed and there is no previous image to roll back to."
