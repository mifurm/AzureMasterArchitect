#!/usr/bin/env bash
# Restores a DocumentDB-compatible session store from a mongodump backup
# produced by backup-documentdb.sh. Restore into a fresh, empty target
# database (for a recovery drill or disaster-recovery failover), then
# repoint DOCUMENTDB_URI/DOCUMENTDB_DATABASE at it.
#
# Usage: DOCUMENTDB_URI=mongodb://user:pass@host:27017 DOCUMENTDB_DATABASE=northstar ./restore-documentdb.sh /path/to/backup-dir/northstar-documentdb-<timestamp>
set -euo pipefail

if [[ -z "${DOCUMENTDB_URI:-}" ]]; then
  echo "DOCUMENTDB_URI must be set to the TARGET (empty) deployment." >&2
  exit 1
fi
database="${DOCUMENTDB_DATABASE:-northstar}"

dump_dir="${1:?Usage: $0 <mongodump-output-directory>}"
if [[ ! -d "$dump_dir/$database" ]]; then
  echo "Expected dump directory $dump_dir/$database not found." >&2
  exit 1
fi

mongorestore --uri="$DOCUMENTDB_URI" --nsInclude="$database.*" "$dump_dir"
echo "Restored $dump_dir into $database."
echo "Verify with: mongosh \"\$DOCUMENTDB_URI/$database\" --eval 'db.sessions.countDocuments({})'"
