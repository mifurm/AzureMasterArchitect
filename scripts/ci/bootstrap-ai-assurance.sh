#!/usr/bin/env bash
# Optional one-time setup for the live-model tier of the AI evaluation and red team (docs/ai-assurance.md).
#
# Usage: scripts/ci/bootstrap-ai-assurance.sh --model-resource <resource id> --deployment <name>
#                                            [--api-version 2024-10-21] [--repo owner/name] [--dry-run]
#
# The live tier sends synthetic attacks to one chat model deployment. It signs in with its OWN identity, so the release
# identity (which can deploy to the environment) never gets a model role and this one cannot deploy anything. It creates,
# idempotently:
#   1. a user-assigned managed identity next to the release identity;
#   2. a federated credential that trusts only this repository's GitHub environment "ai-assurance" (OpenID Connect, no secret);
#   3. "Cognitive Services OpenAI User" on that one model resource and nowhere else (it can call the model, not manage it);
#   4. the GitHub environment (main branch only) and the repository variables AI_ASSURANCE_CLIENT_ID,
#      AI_ASSURANCE_ENDPOINT and AI_ASSURANCE_MODEL. With the variables set, the next release runs the live tier.
#
# Needs: `az` signed in with Owner or User Access Administrator on the model resource, `gh` signed in with admin rights on
# the repository, and scripts/ci/bootstrap-azure.sh already run (it creates the resource group and AZURE_* variables).
# Remove the live tier again by deleting the three AI_ASSURANCE_* variables; the offline tier needs none of this.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=scripts/ci/lib.sh
source "$here/lib.sh"

github_repo=""
model_resource=""
deployment=""
api_version="2024-10-21"
dry_run=0
while (($# > 0)); do
  case "$1" in
    --repo)
      github_repo="${2:?--repo needs owner/name}"
      shift
      ;;
    --model-resource)
      model_resource="${2:?--model-resource needs a resource id}"
      shift
      ;;
    --deployment)
      deployment="${2:?--deployment needs the model deployment name}"
      shift
      ;;
    --api-version)
      api_version="${2:?--api-version needs a version}"
      shift
      ;;
    --dry-run) dry_run=1 ;;
    -h | --help)
      sed -n '2,/^set -/p' "$0" | sed '$d'
      exit 0
      ;;
    *) die "Unknown option: $1" ;;
  esac
  shift
done
[[ -n "$model_resource" && -n "$deployment" ]] || die "--model-resource and --deployment are required (see --help)."
[[ "$model_resource" == /subscriptions/*/providers/Microsoft.CognitiveServices/accounts/* ]] ||
  die "--model-resource must be the resource id of an Azure OpenAI or AI Services account (Microsoft.CognitiveServices/accounts)."

run() {
  if ((dry_run)); then log "[dry-run] $*"; else "$@"; fi
}

[[ -n "$github_repo" ]] || github_repo="$(gh repo view --json nameWithOwner --jq .nameWithOwner)"
resource_group="$(gh variable get AZURE_RESOURCE_GROUP --repo "$github_repo" 2>/dev/null || true)"
[[ -n "$resource_group" ]] || die "The repository variable AZURE_RESOURCE_GROUP is not set. Run scripts/ci/bootstrap-azure.sh first."
tenant_id="$(az account show --query tenantId --output tsv)"
group_location="$(az group show --name "$resource_group" --query location --output tsv)"

endpoint_host="$(az resource show --ids "$model_resource" --query 'properties.endpoint' --output tsv)"
[[ -n "$endpoint_host" ]] || die "Could not read the endpoint of $model_resource."
az resource show --ids "$model_resource/deployments/$deployment" --api-version 2024-10-01 --query name --output tsv >/dev/null ||
  die "The account has no deployment named '$deployment'."
# The OpenAI-compatible chat-completions route of that deployment; the evaluation calls it exactly as the product's extractor does.
host="${endpoint_host%/}"
case "$host" in
  https://*.openai.azure.com | https://*.cognitiveservices.azure.com | https://*.services.ai.azure.com) ;;
  *) die "Unexpected endpoint host $host." ;;
esac
endpoint="$host/openai/deployments/$deployment/chat/completions?api-version=$api_version"

environment="ai-assurance"
identity_group="${resource_group}-cicd"
identity_name="id-github-$(printf '%s' "${github_repo#*/}" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9\n-' '-')-ai-assurance"
subject_prefix="$(gh api "repos/$github_repo/actions/oidc/customization/sub" --jq '.sub_claim_prefix // empty' 2>/dev/null || true)"
subject_prefix="${subject_prefix:-repo:${github_repo}}"
subject="${subject_prefix}:environment:${environment}"

log "Repository            $github_repo (environment $environment)"
log "Model resource        $model_resource"
log "Endpoint              $endpoint"
log "Identity              $identity_name in $identity_group"
log "Federated subject     $subject"

[[ "$(az group exists --name "$identity_group")" == "true" ]] ||
  die "The resource group $identity_group does not exist. Run scripts/ci/bootstrap-azure.sh first."
run az identity create --name "$identity_name" --resource-group "$identity_group" --location "$group_location" \
  --tags purpose=github-oidc-ai-assurance --output none
if ((dry_run)); then
  client_id="<client-id>"
  principal_id="<principal-id>"
else
  client_id="$(az identity show --name "$identity_name" --resource-group "$identity_group" --query clientId --output tsv)"
  principal_id="$(az identity show --name "$identity_name" --resource-group "$identity_group" --query principalId --output tsv)"
fi

credential="github-${environment}"
existing_subject="$(az identity federated-credential show --identity-name "$identity_name" --resource-group "$identity_group" \
  --name "$credential" --query subject --output tsv 2>/dev/null || true)"
if [[ -z "$existing_subject" ]]; then
  run az identity federated-credential create --identity-name "$identity_name" --resource-group "$identity_group" --name "$credential" \
    --issuer https://token.actions.githubusercontent.com --subject "$subject" --audiences api://AzureADTokenExchange --output none
elif [[ "$existing_subject" != "$subject" ]]; then
  log "Federated credential $credential trusted $existing_subject; changing it to $subject."
  run az identity federated-credential update --identity-name "$identity_name" --resource-group "$identity_group" --name "$credential" \
    --subject "$subject" --output none
else
  log "Federated credential $credential already trusts $subject."
fi

role="Cognitive Services OpenAI User"
assigned="$(az role assignment list --assignee "$principal_id" --scope "$model_resource" --role "$role" --query 'length(@)' --output tsv 2>/dev/null || echo 0)"
if [[ "$assigned" != "0" ]] && ((! dry_run)); then
  log "Role '$role' is already assigned on the model resource."
else
  run az role assignment create --assignee-object-id "$principal_id" --assignee-principal-type ServicePrincipal \
    --role "$role" --scope "$model_resource" --output none
fi

run gh api --method PUT "repos/$github_repo/environments/$environment" --input - --silent \
  <<<'{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}'
if ! gh api "repos/$github_repo/environments/$environment/deployment-branch-policies" --jq '.branch_policies[].name' 2>/dev/null | grep -qx main; then
  run gh api --method POST "repos/$github_repo/environments/$environment/deployment-branch-policies" --input - --silent \
    <<<'{"name":"main","type":"branch"}'
fi
run gh variable set AI_ASSURANCE_CLIENT_ID --repo "$github_repo" --body "$client_id"
run gh variable set AI_ASSURANCE_ENDPOINT --repo "$github_repo" --body "$endpoint"
run gh variable set AI_ASSURANCE_MODEL --repo "$github_repo" --body "$deployment"

log
log "Done. Releases and the weekly run now also attack $deployment, signing in as $identity_name (tenant $tenant_id)."
log "That identity can call this one model and nothing else. To run the live tier by hand: az login, then"
log "  AI_ASSURANCE_ENDPOINT='$endpoint' AI_ASSURANCE_MODEL='$deployment' npm run ai:assurance:live"
