#!/usr/bin/env bash
# Smoke test for a running Northstar 112 instance: a local container before it is pushed, or the deployed
# Container App after a rollout.
#
# Usage: scripts/ci/smoke-test.sh <base-url> [--wait <seconds>]
#
# --wait keeps polling GET /api/health/live for that many seconds before the checks start (replica start-up).
# The checks pass whether or not the database is reachable: a stopped database is a supported state (saved-call
# routes answer 503 with Retry-After and GET /api/health reports "degraded"), so it is reported, not failed.
# Exit status is 0 when every check passes. Works with the bash 3.2 that ships with macOS.
set -euo pipefail

base_url=""
wait_seconds=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --wait)
      wait_seconds="${2:?--wait needs a number of seconds}"
      shift 2
      ;;
    -h | --help)
      sed -n '2,10p' "$0"
      exit 0
      ;;
    -*)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
    *)
      base_url="${1%/}"
      shift
      ;;
  esac
done
[[ -n "$base_url" ]] || { echo "Usage: $0 <base-url> [--wait <seconds>]" >&2; exit 2; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
failures=0
report=""

record() {
  local status="$1" name="$2" detail="${3:-}"
  printf '%-5s %-30s %s\n' "$status" "$name" "$detail"
  report+="| $status | $name | ${detail//|/\\|} |"$'\n'
  if [[ "$status" == "FAIL" ]]; then failures=$((failures + 1)); fi
  return 0
}

# get <path> [max-seconds]: prints the HTTP status, leaves the body in $work/body and the headers in $work/headers.
get() {
  local code
  code="$(curl --silent --show-error --location --max-time "${2:-30}" --output "$work/body" --dump-header "$work/headers" \
    --write-out '%{http_code}' "$base_url$1" 2>"$work/curl-error")" || true
  echo "${code:-000}"
}

# json_get <dotted.path>: prints a scalar from $work/body (list items by index), or nothing when absent or not JSON.
json_get() {
  python3 - "$work/body" "$1" <<'PY'
import json, sys
try:
    value = json.load(open(sys.argv[1]))
    for part in filter(None, sys.argv[2].split(".")):
        value = value[int(part)] if isinstance(value, list) else value[part]
    print(json.dumps(value) if isinstance(value, (dict, list)) else value)
except Exception:
    pass
PY
}

# json_length: prints the length of the top-level array in $work/body, or 0.
json_length() {
  python3 - "$work/body" <<'PY'
import json, sys
try:
    value = json.load(open(sys.argv[1]))
    print(len(value) if isinstance(value, list) else 0)
except Exception:
    print(0)
PY
}

deadline=$((SECONDS + wait_seconds))
until [[ "$(get /api/health/live 10)" == "200" ]]; do
  if ((SECONDS >= deadline)); then break; fi
  sleep 3
done

status="$(get /api/health/live)"
if [[ "$status" == "200" && "$(json_get status)" == "ok" ]]; then
  record PASS "GET /api/health/live" "process is live"
else
  record FAIL "GET /api/health/live" "HTTP $status $(cat "$work/curl-error" 2>/dev/null)"
fi

status="$(get /)"
if [[ "$status" == "200" ]] && grep -q 'id="root"' "$work/body"; then
  record PASS "GET /" "web client served"
  missing=""
  grep -qi '^x-content-type-options: nosniff' "$work/headers" || missing="$missing x-content-type-options"
  grep -qi '^strict-transport-security:' "$work/headers" || missing="$missing strict-transport-security"
  if grep -qi '^x-powered-by:' "$work/headers"; then missing="$missing x-powered-by(present)"; fi
  if [[ -z "$missing" ]]; then record PASS "security headers" "helmet defaults present"; else record FAIL "security headers" "$missing"; fi
  asset="$(grep -oE '/assets/[^"]+\.js' "$work/body" | head -n 1 || true)"
  if [[ -n "$asset" ]]; then
    status="$(get "$asset")"
    if [[ "$status" == "200" ]] && grep -qi '^content-type:.*javascript' "$work/headers"; then
      record PASS "GET $asset" "client bundle served"
    else
      record FAIL "GET $asset" "HTTP $status"
    fi
  else
    record FAIL "client bundle" "index.html references no /assets/*.js file"
  fi
else
  record FAIL "GET /" "HTTP $status"
fi

status="$(get /api/health)"
database="$(json_get database.status)"
if [[ "$status" == "200" && "$database" == "ok" ]]; then
  record PASS "GET /api/health" "database ok"
elif [[ "$status" == "503" && "$(json_get status)" == "degraded" && "$database" == "unavailable" ]]; then
  record PASS "GET /api/health" "degraded: database unavailable (supported state, saved calls answer 503)"
else
  record FAIL "GET /api/health" "HTTP $status, database=${database:-unknown}"
fi

# Whether the application can start a stopped database (the Start database button) is reported and never required: it depends on
# the environment's setting and on a one-time grant, and the image under test may be an earlier one that has no such route. What
# is reported is what the route says: the application asks Azure only while the database is down, so it cannot know the grant.
status="$(get /api/database)"
if [[ "$status" == "200" && -n "$(json_get database.status)" ]]; then
  if [[ "$(json_get control.configured)" == "True" ]]; then control="a database server is set for the Start database button"; else control="no database server is set for the Start database button"; fi
  problem="$(json_get control.problem)"
  record INFO "GET /api/database" "database $(json_get database.status); $control${problem:+; Azure said: $problem}"
else
  record INFO "GET /api/database" "not available in this version (HTTP $status)"
fi

# Whether the simulated calls can be heard is reported and never required: it needs Azure AI Speech and the application's role on it,
# and the image under test may be an earlier one that has no such route.
status="$(get /api/voice/status)"
if [[ "$status" == "200" && -n "$(json_get models.speech)" ]]; then
  if [[ "$(json_get available)" == "True" ]]; then
    record INFO "GET /api/voice/status" "spoken calls available ($(json_get models.speech), $(json_get models.transcription))"
  else
    record INFO "GET /api/voice/status" "spoken calls not available: $(json_get reason)"
  fi
else
  record INFO "GET /api/voice/status" "not available in this version (HTTP $status)"
fi

status="$(get /api/scenarios)"
count="$(json_length)"
if [[ "$status" == "200" && "$count" -ge 1 ]]; then record PASS "GET /api/scenarios" "$count scenarios"; else record FAIL "GET /api/scenarios" "HTTP $status, $count scenarios"; fi

# The first evaluation after a start computes the whole ledger and can take several seconds.
status="$(get /api/evaluation 90)"
if [[ "$status" == "200" && "$(head -c 1 "$work/body")" == "{" ]]; then
  record PASS "GET /api/evaluation" "evidence ledger computed"
else
  record FAIL "GET /api/evaluation" "HTTP $status"
fi

status="$(get /api/reporting/executive 60)"
if [[ "$status" == "200" && "$(head -c 1 "$work/body")" == "{" ]]; then record PASS "GET /api/reporting/executive" "executive report"; else record FAIL "GET /api/reporting/executive" "HTTP $status"; fi

status="$(get '/api/sessions?limit=1')"
if [[ "$status" == "200" ]]; then
  record PASS "GET /api/sessions" "saved calls available"
elif [[ "$status" == "503" ]] && grep -qi '^retry-after:' "$work/headers"; then
  record PASS "GET /api/sessions" "503 with Retry-After (database unavailable, supported state)"
else
  record FAIL "GET /api/sessions" "HTTP $status"
fi

echo
if ((failures == 0)); then echo "Smoke test passed against $base_url"; else echo "Smoke test FAILED ($failures check(s)) against $base_url"; fi

if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  {
    echo "### Smoke test: \`$base_url\`"
    echo
    echo "| Result | Check | Detail |"
    echo "|---|---|---|"
    printf '%s' "$report"
  } >>"$GITHUB_STEP_SUMMARY"
fi

((failures == 0))
