#!/usr/bin/env bash
# Restores a PostgreSQL-compatible session store from a pg_dump custom-format
# backup produced by backup-postgres.sh. Restoring into the SAME database
# that is still receiving writes will conflict; restore into a fresh,
# empty database (for a recovery drill or disaster-recovery failover),
# then repoint DATABASE_URL at it.
#
# Usage: DATABASE_URL=postgresql://user:pass@host:5432/dbname ./restore-postgres.sh /path/to/backup.dump
set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL must be set to the TARGET (empty) database." >&2
  exit 1
fi

backup_file="${1:?Usage: $0 <backup-file>}"
if [[ ! -f "$backup_file" ]]; then
  echo "Backup file not found: $backup_file" >&2
  exit 1
fi

pg_restore --no-owner --no-privileges --clean --if-exists --dbname="$DATABASE_URL" "$backup_file"
echo "Restored $backup_file into the target database."
echo "Verify with: psql \"\$DATABASE_URL\" -c 'SELECT count(*) FROM sessions;'"
