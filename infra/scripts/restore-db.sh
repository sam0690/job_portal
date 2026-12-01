#!/usr/bin/env bash
set -euo pipefail

# PostgreSQL restore verification script (restore drill).
# Restores a .dump or .dump.enc file into a verification database and checks row counts.

BACKUP_FILE="${1:-}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
PG_USER="${POSTGRES_USER:-portal}"
PG_CONTAINER="${POSTGRES_CONTAINER:-job_portal-postgres-1}"
TARGET_DB="${RESTORE_TARGET_DB:-job_portal_restore_test}"

if [[ -z "${BACKUP_FILE}" ]]; then
  BACKUP_FILE="$(ls -1t "${BACKUP_DIR}"/*.dump* 2>/dev/null | head -n 1 || true)"
fi

if [[ -z "${BACKUP_FILE}" || ! -f "${BACKUP_FILE}" ]]; then
  echo "[restore] Error: No backup file found. Pass path as arg 1 or run backup-db.sh first." >&2
  exit 1
fi

WORK_DUMP="${BACKUP_FILE}"
CLEANUP_TMP=0
if [[ "${BACKUP_FILE}" == *.enc ]]; then
  if [[ -z "${BACKUP_ENCRYPTION_KEY:-}" ]]; then
    echo "[restore] Error: BACKUP_ENCRYPTION_KEY is required to decrypt ${BACKUP_FILE}" >&2
    exit 1
  fi
  WORK_DUMP="$(mktemp /tmp/restore_XXXXXX.dump)"
  CLEANUP_TMP=1
  openssl enc -d -aes-256-cbc -pbkdf2 -in "${BACKUP_FILE}" -out "${WORK_DUMP}" -pass env:BACKUP_ENCRYPTION_KEY
fi

trap 'if [[ "${CLEANUP_TMP}" -eq 1 ]]; then rm -f "${WORK_DUMP}"; fi' EXIT

echo "[restore] Recreating verification database '${TARGET_DB}'..."
docker exec "${PG_CONTAINER}" psql -U "${PG_USER}" -d postgres -c "DROP DATABASE IF EXISTS ${TARGET_DB};"
docker exec "${PG_CONTAINER}" psql -U "${PG_USER}" -d postgres -c "CREATE DATABASE ${TARGET_DB};"
docker exec "${PG_CONTAINER}" psql -U "${PG_USER}" -d "${TARGET_DB}" -c "CREATE EXTENSION IF NOT EXISTS citext; CREATE EXTENSION IF NOT EXISTS pg_trgm;"

echo "[restore] Restoring ${BACKUP_FILE} into '${TARGET_DB}'..."
docker exec -i "${PG_CONTAINER}" pg_restore -U "${PG_USER}" -d "${TARGET_DB}" --no-owner --no-acl < "${WORK_DUMP}"

echo "[restore] Verifying restored tables and row counts..."
docker exec "${PG_CONTAINER}" psql -U "${PG_USER}" -d "${TARGET_DB}" -c "
  SELECT 'users' AS table_name, COUNT(*) AS rows FROM users
  UNION ALL SELECT 'jobs', COUNT(*) FROM jobs
  UNION ALL SELECT 'courses', COUNT(*) FROM courses
  UNION ALL SELECT 'orders', COUNT(*) FROM orders;
"

echo "[restore] Cleaning up verification database '${TARGET_DB}'..."
docker exec "${PG_CONTAINER}" psql -U "${PG_USER}" -d postgres -c "DROP DATABASE IF EXISTS ${TARGET_DB};"
echo "[restore] Restore drill PASSED."
