#!/usr/bin/env bash
# Builds the container image, boots it, smoke-tests it and scans it, so a broken or vulnerable image is stopped before
# anything is pushed. The same script runs on a developer machine (`npm run verify:image`), in pull requests and in the
# deployment pipeline.
#
# Usage: scripts/ci/verify-image.sh [image-tag]        (default tag: northstar-112-poc:verify)
#
# Needs Docker. The image is built for linux/amd64 (override with PLATFORM). The vulnerability and secret scan runs when
# `trivy` is on the PATH (set SKIP_SCAN=1 to skip it). It fails on HIGH or CRITICAL findings that have a fix available,
# and on any secret baked into a layer.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
# shellcheck source=scripts/ci/lib.sh
source "$here/lib.sh"

tag="${1:-northstar-112-poc:verify}"
container=""
cleanup() {
  if [[ -n "$container" ]]; then docker rm --force "$container" >/dev/null 2>&1 || true; fi
}
trap cleanup EXIT

log "Building $tag for ${PLATFORM:-linux/amd64}"
# Container Apps runs linux/amd64. Pinning the platform keeps an Apple Silicon build from producing an arm64 image that
# the service cannot pull; set PLATFORM=linux/arm64 for a faster local-only check.
docker build --platform "${PLATFORM:-linux/amd64}" --tag "$tag" "$repo"

log "Booting $tag with embedded storage"
container="$(docker run --detach --publish 127.0.0.1::3001 --env POC_DATA_MODE=synthetic-only "$tag")"
port="$(docker port "$container" 3001/tcp | head -n 1 | sed 's/.*://')"
if ! "$here/smoke-test.sh" "http://127.0.0.1:$port" --wait 90; then
  docker logs "$container" 2>&1 | tail -n 40 >&2
  die "The container did not pass the smoke test."
fi

health=""
for _ in $(seq 1 12); do
  health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$container")"
  [[ "$health" == "healthy" ]] && break
  sleep 5
done
[[ "$health" == "healthy" ]] || die "The image HEALTHCHECK did not report healthy (status: ${health:-none})."
log "Container HEALTHCHECK is healthy."
cleanup
container=""

if [[ "${SKIP_SCAN:-0}" == "1" ]]; then
  log "SKIP_SCAN=1: the vulnerability scan was skipped."
elif command -v trivy >/dev/null 2>&1; then
  log "Scanning $tag for fixable HIGH/CRITICAL vulnerabilities and embedded secrets"
  report="$(mktemp)"
  trap 'cleanup; rm -f "$report"' EXIT
  trivy image --quiet --scanners vuln,secret --severity HIGH,CRITICAL --ignore-unfixed --format json --output "$report" "$tag"
  python3 - "$report" "$tag" <<'PY' || die "The image scan found blocking findings."
import json, sys

data = json.load(open(sys.argv[1]))
findings = []
for result in data.get("Results", []):
    for item in result.get("Vulnerabilities") or []:
        fixed = item.get("FixedVersion", "")
        findings.append(("vulnerability", item["Severity"], item["VulnerabilityID"], f'{item["PkgName"]} {item["InstalledVersion"]} -> {fixed}', result["Target"]))
    for item in result.get("Secrets") or []:
        findings.append(("secret", item["Severity"], item["RuleID"], item.get("Title", ""), result["Target"]))

print(f"Image scan: {len(findings)} blocking finding(s) (HIGH or CRITICAL with a fix available, or secrets).")
for kind, severity, ident, detail, target in findings[:40]:
    print(f"  {severity:8} {kind:13} {ident:22} {detail}  [{target}]")
sys.exit(1 if findings else 0)
PY
else
  die "trivy is not installed; install it or set SKIP_SCAN=1 to skip the scan."
fi
log "Image $tag verified."
