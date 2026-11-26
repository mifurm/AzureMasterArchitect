#!/usr/bin/env bash
# Shared helpers for the pipeline scripts. Source this file; it does nothing on its own.
# shellcheck shell=bash

log() { printf '%s\n' "$*"; }

die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

# require_env NAME...: stops when a variable is unset or empty.
require_env() {
  local name
  for name in "$@"; do
    [[ -n "${!name:-}" ]] || die "$name is required."
  done
}

# mask VALUE: keeps a derived secret out of the GitHub Actions log.
mask() {
  if [[ -n "${GITHUB_ACTIONS:-}" ]]; then printf '::add-mask::%s\n' "$1"; fi
}

# summary TEXT: appends Markdown to the job summary when running in GitHub Actions.
summary() {
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then printf '%s\n' "$*" >>"$GITHUB_STEP_SUMMARY"; fi
}

# output NAME VALUE: sets a step output when running in GitHub Actions. A line break in the value would start another
# output (the last one with a name wins), so it is refused rather than written.
output() {
  case "$2" in
    *$'\n'* | *$'\r'*) die "The value of the step output '$1' contains a line break." ;;
  esac
  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then printf '%s=%s\n' "$1" "$2" >>"$GITHUB_OUTPUT"; fi
}

ensure_containerapp_extension() {
  if ! az extension show --name containerapp >/dev/null 2>&1; then
    az extension add --name containerapp --yes --only-show-errors
  fi
}

# find_app: prints the name of the Container App tagged azd-service-name=web in $AZURE_RESOURCE_GROUP (empty when absent).
find_app() {
  az containerapp list --resource-group "$AZURE_RESOURCE_GROUP" \
    --query "[?tags.\"azd-service-name\"=='web'].name | [0]" --output tsv 2>/dev/null || true
}

# find_database: prints the PostgreSQL flexible server name in $AZURE_RESOURCE_GROUP (empty when absent).
find_database() {
  az postgres flexible-server list --resource-group "$AZURE_RESOURCE_GROUP" --query '[0].name' --output tsv 2>/dev/null || true
}

# ensure_database_running: the tenant's governance automation stops the server every night, and neither a what-if
# nor a deployment of the template works while it is stopped (ServerStoppedError), so start it first.
ensure_database_running() {
  local name state waited=0
  name="$(find_database)"
  [[ -n "$name" ]] || return 0
  while true; do
    state="$(az postgres flexible-server show --resource-group "$AZURE_RESOURCE_GROUP" --name "$name" --query state --output tsv)"
    case "$state" in
      Ready)
        log "PostgreSQL server $name is ready."
        return 0
        ;;
      Stopped)
        log "PostgreSQL server $name is stopped (nightly governance stop); starting it, this takes about 2 minutes."
        az postgres flexible-server start --resource-group "$AZURE_RESOURCE_GROUP" --name "$name" --only-show-errors
        ;;
      Starting | Updating | Stopping)
        log "PostgreSQL server $name is $state; waiting."
        sleep 15
        waited=$((waited + 15))
        ((waited < 1200)) || die "PostgreSQL server $name stayed in state $state for 20 minutes."
        ;;
      *)
        die "PostgreSQL server $name is in unexpected state '$state'."
        ;;
    esac
  done
}
