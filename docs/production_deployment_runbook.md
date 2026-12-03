# Production Deployment Runbook

This runbook covers deploying the Job & Course Portal to a hardened Linux VPS using [docker-compose.prod.yml](file:///home/sam069/techsphere/job_portal/docker-compose.prod.yml) and [Caddyfile](file:///home/sam069/techsphere/job_portal/infra/caddy/Caddyfile), backed by Managed PostgreSQL 16, Backblaze B2, and Cloudflare.

## 1. Prerequisites & Provisioning
1. **Managed PostgreSQL 16:**
   - Enable automated daily snapshots + Point-in-Time Recovery (PITR, RPO ≤ 15 min).
   - Enable extensions `citext` and `pg_trgm` on the production database.
   - Restrict ingress to the App VPS IP over TLS (`?ssl=require` or `sslmode=require`).
2. **Backblaze B2 Buckets:**
   - `portal-private` (private ACL): CVs, course PDFs, private assets.
   - `portal-public` (public ACL): company logos, course thumbnails.
   - `portal-db-backups` (private ACL): nightly encrypted `pg_dump` archives.
   - Apply CORS rules for browser presigned `PUT` uploads and a 24-hour incomplete-multipart abort lifecycle rule.
3. **Cloudflare Tunnel (`cloudflared`):**
   - In **Cloudflare Zero Trust** -> **Networks** -> **Tunnels**, create a new **Cloudflared** tunnel and copy the `TUNNEL_TOKEN` into `.env.production` as `CLOUDFLARE_TUNNEL_TOKEN`.
   - Add a **Public Hostname** route for your domain pointing to `http://caddy:80` (Caddy routes `/api/v1/*` and `/health/*` to `api:8000` and all other requests to `frontend:3000`).
   - SSL/TLS mode: **Full** or **Full (strict)** at Cloudflare Edge (traffic between Cloudflare and `cloudflared` is encrypted by the tunnel; no host ports `80`/`443` need to be opened on the VPS).
   - Enable WAF Managed Rules + rate limiting on `/api/v1/auth/*`.
4. **Observability & Alerting:**
   - Configure `SENTRY_DSN` (backend/worker) and `NEXT_PUBLIC_SENTRY_DSN` (frontend).
   - Point BetterStack / UptimeRobot HTTP monitors at `https://<DOMAIN>/health/ready` (1-min interval, alert on non-200).

## 2. Environment Configuration (`.env.production`)
Copy `.env.example` to `.env.production` on the VPS and set:
- `ENVIRONMENT=production`
- `JWT_SECRET_KEY` (≥ 32 random chars)
- `DATABASE_URL` (`postgresql+asyncpg://...`)
- `REDIS_PASSWORD`
- `CLOUDFLARE_TUNNEL_TOKEN`
- `CORS_ORIGINS=["https://<DOMAIN>"]` and `FRONTEND_URL=https://<DOMAIN>`
- `B2_ENDPOINT_URL`, `B2_KEY_ID`, `B2_APPLICATION_KEY`
- `ESEWA_*` and `KHALTI_*` live credentials
- `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`

## 3. Initial Deploy & Rolling Updates
```bash
# Build and start production services (runs alembic upgrade head before uvicorn)
docker compose -f docker-compose.prod.yml up -d --build

# Verify readiness gate
curl -sf https://<DOMAIN>/health/ready
```

## 4. Nightly Backups & Restore Drill
Schedule via cron on the VPS (or CI/CD runner):
```bash
0 2 * * * cd /opt/job_portal && BACKUP_ENCRYPTION_KEY=... B2_BACKUP_BUCKET=portal-db-backups ./infra/scripts/backup-db.sh >> /var/log/portal-backup.log 2>&1
```
Quarterly restore drill:
```bash
./infra/scripts/restore-db.sh /path/to/backup.dump.enc
```
