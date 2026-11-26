#!/usr/bin/env bash
# Runs a command against the release image: loads the image the build job exported, starts it with embedded storage on a
# free loopback port, waits until it answers, runs the command with AI_ASSURANCE_API_URL pointing at it, and removes the
# container afterwards. The image is the one that will be pushed, not a rebuild.
#
# Usage: scripts/ci/with-image.sh [--env NAME=VALUE]... <image-tag> <image.tar.gz> -- <command> [args...]
#
# --env passes a setting to the container (the AI red team lifts the request rate limit, which it does not test).
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=scripts/ci/lib.sh
source "$here/lib.sh"

container_env=()
while [[ "${1:-}" == "--env" ]]; do
  container_env+=(--env "${2:?--env needs NAME=VALUE}")
  shift 2
done
tag="${1:?Usage: with-image.sh [--env NAME=VALUE]... <image-tag> <image.tar.gz> -- <command> [args...]}"
archive="${2:?Usage: with-image.sh [--env NAME=VALUE]... <image-tag> <image.tar.gz> -- <command> [args...]}"
shift 2
[[ "${1:-}" == "--" ]] || die "Put -- between the image and the command."
shift
(($# > 0)) || die "Give a command to run against the image."
[[ -f "$archive" ]] || die "The image archive $archive does not exist."

container=""
cleanup() {
  if [[ -n "$container" ]]; then docker rm --force "$container" >/dev/null 2>&1 || true; fi
}
trap cleanup EXIT

log "Loading $tag from $archive"
gzip --decompress --stdout "$archive" | docker load >/dev/null
container="$(docker run --detach --publish 127.0.0.1::3001 --env POC_DATA_MODE=synthetic-only ${container_env[@]+"${container_env[@]}"} "$tag")"
port="$(docker port "$container" 3001/tcp | head -n 1 | sed 's/.*://')"
url="http://127.0.0.1:$port"
if ! "$here/smoke-test.sh" "$url" --wait 90; then
  docker logs "$container" 2>&1 | tail -n 40 >&2
  die "The release image did not pass the smoke test, so it was not attacked."
fi
log "Release image $tag is serving on $url"
AI_ASSURANCE_API_URL="$url" "$@"
