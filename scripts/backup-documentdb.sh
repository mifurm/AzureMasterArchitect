#!/usr/bin/env bash
# Backs up the DocumentDB-compatible session store using mongodump.
#
# RTO/RPO assumptions (operator must size infrastructure to meet these):
#   - RPO target: the interval between scheduled runs of this script.
#     mongodump takes a point-in-time-consistent snapshot per collection but
#     is not a continuous oplog-tailing backup; for a tighter RPO, pair this
#     with the database's own oplog/point-in-time recovery feature if the
#     self-hosted DocumentDB engine provides one.
#   - RTO target: dominated by `restore-documentdb.sh`'s run time, which
#     scales with data volume; measure it before relying on a specific
#     recovery time.
#
# Usage: DOCUMENTDB_URI=mongodb://user:pass@host:27017 DOCUMENTDB_DATABASE=northstar ./backup-documentdb.sh /path/to/backup-dir
set -euo pipefail

if [[ -z "${DOCUMENTDB_URI:-}" ]]; then
  echo "DOCUMENTDB_URI must be set." >&2
  exit 1
fi
database="${DOCUMENTDB_DATABASE:-northstar}"

backup_dir="${1:?Usage: $0 <backup-directory>}"
mkdir -p "$backup_dir"
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
output_dir="$backup_dir/northstar-documentdb-$timestamp"

mongodump --uri="$DOCUMENTDB_URI" --db="$database" --out="$output_dir"
chmod -R go-rwx "$output_dir"
echo "Backup written to $output_dir"
