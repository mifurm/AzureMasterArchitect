#!/usr/bin/env bash
# Backs up the PostgreSQL-compatible session store using pg_dump's custom
# format (compressed, supports selective/parallel restore). This operates on
# the database itself: it is independent of, and complementary to, the
# application-level audit hash chain and JSON export API.
#
# RTO/RPO assumptions (operator must size infrastructure to meet these):
#   - RPO target: the interval between scheduled runs of this script (for
#     example, run every 15 minutes via cron/systemd timer for a 15-minute
#     RPO). This script takes a single point-in-time snapshot; it does not
#     implement continuous WAL archiving/PITR.
#   - RTO target: dominated by `restore-postgres.sh`'s run time, which scales
#     with database size; measure it against a representative data volume
#     before relying on a specific recovery time.
#
# Usage: DATABASE_URL=postgresql://user:pass@host:5432/dbname ./backup-postgres.sh /path/to/backup-dir
set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL must be set." >&2
  exit 1
fi

backup_dir="${1:?Usage: $0 <backup-directory>}"
mkdir -p "$backup_dir"
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
output_file="$backup_dir/northstar-postgres-$timestamp.dump"

pg_dump --format=custom --no-owner --no-privileges --file="$output_file" "$DATABASE_URL"
chmod 600 "$output_file"
echo "Backup written to $output_file"
