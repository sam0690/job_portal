#!/usr/bin/env bash
set -euo pipefail

# PostgreSQL custom-format backup with optional AES-256-CBC encryption and B2 upload.
# Works against either the local Docker Compose postgres container or a remote PG_URL.

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
PG_USER="${POSTGRES_USER:-portal}"
PG_DB="${POSTGRES_DB:-job_portal}"
PG_CONTAINER="${POSTGRES_CONTAINER:-job_portal-postgres-1}"

mkdir -p "${BACKUP_DIR}"
RAW_FILE="${BACKUP_DIR}/${PG_DB}_${TIMESTAMP}.dump"

echo "[backup] Dumping database '${PG_DB}'..."
if [[ -n "${DATABASE_SYNC_URL:-}" ]]; then
  pg_dump --format=custom --no-owner --no-acl "${DATABASE_SYNC_URL}" > "${RAW_FILE}"
else
  docker exec "${PG_CONTAINER}" pg_dump -U "${PG_USER}" -d "${PG_DB}" --format=custom --no-owner --no-acl > "${RAW_FILE}"
fi

FINAL_FILE="${RAW_FILE}"
if [[ -n "${BACKUP_ENCRYPTION_KEY:-}" ]]; then
  ENC_FILE="${RAW_FILE}.enc"
  openssl enc -aes-256-cbc -salt -pbkdf2 -in "${RAW_FILE}" -out "${ENC_FILE}" -pass env:BACKUP_ENCRYPTION_KEY
  rm -f "${RAW_FILE}"
  FINAL_FILE="${ENC_FILE}"
  echo "[backup] Encrypted backup created: ${FINAL_FILE}"
else
  echo "[backup] Backup created: ${FINAL_FILE}"
fi

if [[ -n "${B2_BACKUP_BUCKET:-}" && -n "${B2_ENDPOINT_URL:-}" ]]; then
  echo "[backup] Uploading ${FINAL_FILE} to s3://${B2_BACKUP_BUCKET}/..."
  aws --endpoint-url "${B2_ENDPOINT_URL}" s3 cp "${FINAL_FILE}" "s3://${B2_BACKUP_BUCKET}/$(basename "${FINAL_FILE}")"
fi

echo "[backup] Done: ${FINAL_FILE}"
