#!/usr/bin/env bash
# One-time setup that lets GitHub Actions deploy to Azure without any stored secret.
#
# Usage: scripts/ci/bootstrap-azure.sh [--repo owner/name] [--environment production] [--enforce-sha-pinning] [--dry-run]
#
# It creates, idempotently:
#   1. a user-assigned managed identity in a separate resource group, so the pipeline's own rights can never reach
#      the identity or its trust configuration;
#   2. a federated credential that trusts only this repository's GitHub environment (OpenID Connect, no secret);
#   3. Contributor on the environment's resource group plus Role Based Access Control Administrator on it, limited by a
#      condition to the role assignments infra/main.bicep itself creates (AcrPull, Speech User, Maps Data Reader);
#   4. the GitHub environment (deployments from main only) and the repository variables the workflows read.
#
# Needs: `az` signed in with Owner (or User Access Administrator) on the subscription, and `gh` signed in with admin
# rights on the repository. Reads AZURE_RESOURCE_GROUP, AZURE_ENV_NAME, AZURE_LOCATION, AZURE_AI_SERVICES_LOCATION and
# PUBLIC_DEMO_INGRESS from the environment, falling back to the active azd environment (`azd env get-value`).
# --enforce-sha-pinning also makes GitHub reject any workflow action that is not pinned to a commit SHA.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo_root="$(cd "$here/../.." && pwd)"
# shellcheck source=scripts/ci/lib.sh
source "$here/lib.sh"

github_repo=""
environment="production"
enforce_pinning=0
dry_run=0
while (($# > 0)); do
  case "$1" in
    --repo)
      github_repo="${2:?--repo needs owner/name}"
      shift
      ;;
    --environment)
      environment="${2:?--environment needs a name}"
      shift
      ;;
    --enforce-sha-pinning) enforce_pinning=1 ;;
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

azd_value() { (cd "$repo_root" && azd env get-value "$1" 2>/dev/null) || true; }
setting() { # NAME: environment value, else the azd environment's
  local value="${!1:-}"
  [[ -n "$value" ]] || value="$(azd_value "$1")"
  printf '%s' "$value"
}

[[ -n "$github_repo" ]] || github_repo="$(gh repo view --json nameWithOwner --jq .nameWithOwner)"
resource_group="$(setting AZURE_RESOURCE_GROUP)"
env_name="$(setting AZURE_ENV_NAME)"
location="$(setting AZURE_LOCATION)"
ai_location="$(setting AZURE_AI_SERVICES_LOCATION)"
public_ingress="$(setting PUBLIC_DEMO_INGRESS)"
[[ -n "$resource_group" && -n "$env_name" && -n "$location" ]] ||
  die "AZURE_RESOURCE_GROUP, AZURE_ENV_NAME and AZURE_LOCATION are required (set them or select an azd environment)."
case "$public_ingress" in
  true | false) ;;
  *) die "PUBLIC_DEMO_INGRESS must be 'true' or 'false' (it decides whether the demonstration is reachable from the internet)." ;;
esac

subscription_id="$(az account show --query id --output tsv)"
tenant_id="$(az account show --query tenantId --output tsv)"
scope="/subscriptions/$subscription_id/resourceGroups/$resource_group"
az group show --name "$resource_group" --query name --output tsv >/dev/null ||
  die "Resource group $resource_group does not exist. Create the environment's resource group first."
group_location="$(az group show --name "$resource_group" --query location --output tsv)"

identity_group="${resource_group}-cicd"
identity_name="id-github-$(printf '%s' "${github_repo#*/}" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9\n-' '-')"
# The prefix of the OIDC token's subject is whatever the repository is configured to emit. Newer repositories use the
# immutable form repo:<owner>@<owner id>/<repo>@<repo id> (it survives renames and cannot be claimed by a re-created
# repository); older ones use repo:<owner>/<repo>. A credential that does not match exactly is rejected at sign-in.
subject_prefix="$(gh api "repos/$github_repo/actions/oidc/customization/sub" --jq '.sub_claim_prefix // empty' 2>/dev/null || true)"
subject_prefix="${subject_prefix:-repo:${github_repo}}"
subject="${subject_prefix}:environment:${environment}"

log "Repository            $github_repo (environment $environment)"
log "Azure                 subscription $subscription_id, resource group $resource_group ($group_location)"
log "Identity              $identity_name in $identity_group"
log "Federated subject     $subject"

# 1. Identity in its own resource group.
if [[ "$(az group exists --name "$identity_group")" != "true" ]]; then
  run az group create --name "$identity_group" --location "$group_location" --tags purpose=github-oidc "azd-env-name=$env_name" --output none
fi
run az identity create --name "$identity_name" --resource-group "$identity_group" --location "$group_location" \
  --tags purpose=github-oidc "azd-env-name=$env_name" --output none
if ((dry_run)); then
  client_id="<client-id>"
  principal_id="<principal-id>"
else
  client_id="$(az identity show --name "$identity_name" --resource-group "$identity_group" --query clientId --output tsv)"
  principal_id="$(az identity show --name "$identity_name" --resource-group "$identity_group" --query principalId --output tsv)"
fi

# 2. Federated credential for the environment.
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

# 3. Role assignments on the environment's resource group.
role_ids="$(python3 - "$repo_root/infra/main.bicep" <<'PY'
import re, sys
text = open(sys.argv[1]).read()
ids = sorted(set(re.findall(r"roleDefinitions'\s*,\s*'([0-9a-fA-F-]{36})'", text)))
print(", ".join(ids))
PY
)"
[[ -n "$role_ids" ]] || die "Found no role definition IDs in infra/main.bicep; the delegation condition cannot be built."
condition="((!(ActionMatches{'Microsoft.Authorization/roleAssignments/write'})) OR (@Request[Microsoft.Authorization/roleAssignments:RoleDefinitionId] ForAnyOfAnyValues:GuidEquals {${role_ids}} AND @Request[Microsoft.Authorization/roleAssignments:PrincipalType] ForAnyOfAnyValues:StringEqualsIgnoreCase {'ServicePrincipal'})) AND ((!(ActionMatches{'Microsoft.Authorization/roleAssignments/delete'})) OR (@Resource[Microsoft.Authorization/roleAssignments:RoleDefinitionId] ForAnyOfAnyValues:GuidEquals {${role_ids}} AND @Resource[Microsoft.Authorization/roleAssignments:PrincipalType] ForAnyOfAnyValues:StringEqualsIgnoreCase {'ServicePrincipal'}))"
log "Delegated role assignments are limited to: $role_ids"

assign_role() { # ROLE [CONDITION]
  local role="$1" assigned
  assigned="$(az role assignment list --assignee "$principal_id" --scope "$scope" --role "$role" --query 'length(@)' --output tsv 2>/dev/null || echo 0)"
  if [[ "$assigned" != "0" ]] && ((! dry_run)); then
    log "Role '$role' is already assigned on $resource_group."
    return 0
  fi
  if [[ -n "${2:-}" ]]; then
    run az role assignment create --assignee-object-id "$principal_id" --assignee-principal-type ServicePrincipal \
      --role "$role" --scope "$scope" --condition "$2" --condition-version 2.0 --output none
  else
    run az role assignment create --assignee-object-id "$principal_id" --assignee-principal-type ServicePrincipal \
      --role "$role" --scope "$scope" --output none
  fi
}
assign_role "Contributor"
assign_role "Role Based Access Control Administrator" "$condition"

# 4. GitHub environment and variables.
run gh api --method PUT "repos/$github_repo/environments/$environment" --input - --silent \
  <<<'{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}'
if ! gh api "repos/$github_repo/environments/$environment/deployment-branch-policies" --jq '.branch_policies[].name' 2>/dev/null | grep -qx main; then
  run gh api --method POST "repos/$github_repo/environments/$environment/deployment-branch-policies" --input - --silent \
    <<<'{"name":"main","type":"branch"}'
fi

set_variable() {
  if [[ -n "$2" ]]; then run gh variable set "$1" --repo "$github_repo" --body "$2"; fi
}
set_variable AZURE_CLIENT_ID "$client_id"
set_variable AZURE_TENANT_ID "$tenant_id"
set_variable AZURE_SUBSCRIPTION_ID "$subscription_id"
set_variable AZURE_RESOURCE_GROUP "$resource_group"
set_variable AZURE_ENV_NAME "$env_name"
set_variable AZURE_LOCATION "$location"
set_variable AZURE_AI_SERVICES_LOCATION "$ai_location"
set_variable PUBLIC_DEMO_INGRESS "$public_ingress"
set_variable FABRIC_WORKSPACE_ID "$(setting FABRIC_WORKSPACE_ID)"
set_variable FABRIC_REPORT_ID "$(setting FABRIC_REPORT_ID)"
set_variable FABRIC_TENANT_ID "$(setting FABRIC_TENANT_ID)"

if ((enforce_pinning)); then
  run gh api --method PUT "repos/$github_repo/actions/permissions" --input - --silent \
    <<<'{"enabled":true,"allowed_actions":"all","sha_pinning_required":true}'
fi

log
log "Done. The workflows authenticate as $identity_name (client id $client_id); no secret is stored anywhere."
log "Optional: add required reviewers to the '$environment' environment (Settings > Environments) to approve each deployment."
