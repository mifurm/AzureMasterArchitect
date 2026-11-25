#!/usr/bin/env bash
# Installs pinned, checksum-verified tools for the pipelines (linux/amd64 release artifacts).
#
# Usage: scripts/ci/install-tools.sh <tool> [<tool>...]
#
# The versions, download URLs and SHA-256 digests live in scripts/ci/tools.lock. Tools are installed into
# $TOOLS_DIR (default: $HOME/.local/bin), which is added to $GITHUB_PATH when running in GitHub Actions.
# On a developer machine install the same tools with your package manager instead (see docs/cicd.md).
set -euo pipefail

if (($# == 0)); then
  echo "Usage: $0 <tool> [<tool>...]" >&2
  exit 2
fi

if [[ "$(uname -s)-$(uname -m)" != "Linux-x86_64" ]]; then
  echo "The pinned binaries are linux/amd64 builds; this is $(uname -s)-$(uname -m). Install the tools with your package manager." >&2
  exit 2
fi

lock="$(cd "$(dirname "$0")" && pwd)/tools.lock"
dest="${TOOLS_DIR:-$HOME/.local/bin}"
mkdir -p "$dest"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

for tool in "$@"; do
  line="$(grep -E "^${tool}[[:space:]]" "$lock" || true)"
  if [[ -z "$line" ]]; then
    echo "Unknown tool '$tool'. Known tools: $(grep -vE '^[[:space:]]*(#|$)' "$lock" | awk '{print $1}' | paste -sd' ' -)" >&2
    exit 2
  fi
  read -r name version sha256 kind member url <<<"$line"
  echo "Installing $name $version"
  curl --fail --silent --show-error --location --retry 3 --retry-delay 2 --output "$work/$name.download" "$url"
  if ! echo "$sha256  $work/$name.download" | sha256sum --check --status; then
    echo "Checksum mismatch for $name $version: refusing to install $url" >&2
    exit 1
  fi
  case "$kind" in
    tgz)
      tar -xzf "$work/$name.download" -C "$work" "$member"
      install -m 0755 "$work/$member" "$dest/$name"
      ;;
    bin)
      install -m 0755 "$work/$name.download" "$dest/$name"
      ;;
    *)
      echo "Unsupported kind '$kind' for $name in $lock" >&2
      exit 2
      ;;
  esac
done

if [[ -n "${GITHUB_PATH:-}" ]]; then
  echo "$dest" >>"$GITHUB_PATH"
fi
