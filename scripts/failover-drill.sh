#!/usr/bin/env bash
# Scripted failover/recovery drill for the PostgreSQL-compatible store,
# tying together backup-postgres.sh and restore-postgres.sh into one
# end-to-end exercise and measuring an empirical recovery time. Run this
# periodically (see docs/resilience-scale-roadmap.md, P1 item 11) against a
# non-production environment to validate your actual RTO, rather than
# assuming the scripts work together correctly.
#
# This script does NOT fail over live traffic, update DNS, or coordinate
# with a load balancer; it measures and validates the backup/restore path
# that a real failover runbook would use as one of its steps. A complete
# failover runbook also needs: promoting or provisioning the target
# database, repointing DATABASE_URL (or DOCUMENTDB_URI)/secrets for every
# running instance, and a health-check-gated cutover - those steps are
# environment-specific and are intentionally left to the operator.
#
# Usage:
#   SOURCE_DATABASE_URL=postgresql://... TARGET_DATABASE_URL=postgresql://... \
#     ./failover-drill.sh /tmp/failover-drill
set -euo pipefail

if [[ -z "${SOURCE_DATABASE_URL:-}" || -z "${TARGET_DATABASE_URL:-}" ]]; then
  echo "SOURCE_DATABASE_URL and TARGET_DATABASE_URL (an empty target database) must both be set." >&2
  exit 1
fi

work_dir="${1:?Usage: $0 <work-directory>}"
mkdir -p "$work_dir"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "== Failover drill started at $(date -u --iso-8601=seconds) =="
start_epoch=$(date +%s)

echo "-- Backing up source database --"
DATABASE_URL="$SOURCE_DATABASE_URL" "$script_dir/backup-postgres.sh" "$work_dir"
backup_file="$(ls -t "$work_dir"/northstar-postgres-*.dump | head -n1)"

echo "-- Restoring into target database --"
DATABASE_URL="$TARGET_DATABASE_URL" "$script_dir/restore-postgres.sh" "$backup_file"

echo "-- Verifying the target has data --"
session_count="$(psql "$TARGET_DATABASE_URL" -tAc 'SELECT count(*) FROM sessions;')"
echo "Target database now has $session_count session(s)."

end_epoch=$(date +%s)
elapsed=$((end_epoch - start_epoch))
echo "== Failover drill completed in ${elapsed}s =="
echo "Record this duration as empirical evidence toward your RTO target; it is not itself an approved RTO."
