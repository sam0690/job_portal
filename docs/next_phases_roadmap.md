# Next Phases Roadmap (Post-Milestone 7)

With **Milestones 0–7 (MVP)** completed on `pre-dev` (as of commit `9e01a02`), this document defines the next phases of work—starting with **Production Go-Live (Milestone 8)** followed by **Post-MVP / Phase 2** capabilities (Milestones 9–12) derived from Section 1.4, ADR-01, ADR-05, Phase 8.3, and Phase 10.1 of [job_portal_platform_architecture_specification.md](file:///home/sam069/techsphere/job_portal/docs/job_portal_platform_architecture_specification.md).

---

## Milestone 8: Production Launch & Operational Verification

* **Objective:** Provision production infrastructure, validate staging against all automated gates, and launch the MVP to live traffic.
* **Dependencies:** Milestone 7, [production_deployment_runbook.md](file:///home/sam069/techsphere/job_portal/docs/production_deployment_runbook.md).
* **Infrastructure Tasks:**
  * [ ] Provision Managed PostgreSQL 16 with PITR enabled (RPO ≤ 15 min), `citext` and `pg_trgm` extensions, and TLS-only ingress.
  * [ ] Provision Backblaze B2 buckets (`portal-private`, `portal-public`, `portal-db-backups`) with CORS rules and 24-hour incomplete-multipart abort lifecycle policy.
  * [ ] Configure Cloudflare DNS, SSL/TLS (**Full (strict)**), WAF managed rules, and `/api/v1/auth/*` rate limiting.
  * [ ] Provision hardened Linux VPS and deploy via [docker-compose.prod.yml](file:///home/sam069/techsphere/job_portal/docker-compose.prod.yml) and [Caddyfile](file:///home/sam069/techsphere/job_portal/infra/caddy/Caddyfile).
  * [ ] Configure Sentry DSNs and BetterStack/UptimeRobot monitors against `/health/ready`.
* **Verification & Release Tasks:**
  * [ ] Run all 5 Playwright E2E specs (`frontend/e2e/01-*.spec.ts` – `05-*.spec.ts`) against staging.
  * [ ] Run `k6` baseline load test (`infra/load/k6-baseline.js`) and confirm public job search p95 < 250ms, 0% 5xx, and `429` rate limits.
  * [ ] Perform a full backup-and-restore drill using `infra/scripts/backup-db.sh` and `infra/scripts/restore-db.sh`, and schedule nightly encrypted `pg_dump` cron.
  * [ ] Verify live eSewa/Khalti checkout & webhook callbacks in staging/sandbox.
  * [ ] Merge `pre-dev` → `main` and tag the `v1.0.0` release.
* **Definition of Done:** Production is live over HTTPS with monitoring, alerting, and verified nightly backups active.

---

## Milestone 9: Video Streaming, Multipart Uploads & Course Engagement

* **Objective:** Upgrade courses from text/PDFs to rich multimedia learning with video lessons, quizzes, and certificates.
* **Dependencies:** Milestone 8.
* **Backend & Storage Tasks:**
  * [ ] Implement **Presigned Multipart Uploads** in `core/storage.py` for files `> 25 MB` (ADR-05), paired with B2's 24h incomplete-multipart abort rule.
  * [ ] Wire video lesson playback to a streaming provider (Bunny Stream or Cloudflare Stream) using the existing `content_type` and `media_url`/`provider` schema hooks (ADR-01), with signed/HLS playback URLs gated by active enrollment.
  * [ ] Add **Quizzes & Assessments** models/endpoints (questions, options, attempts, passing threshold).
  * [ ] Add **Automated PDF Certificates** generated via ARQ worker on 100% course/quiz completion and stored in `portal-private`.
* **Frontend Tasks:**
  * [ ] Build multipart chunked uploader with pause/resume/progress for large admin course assets.
  * [ ] Integrate HLS video player into `/dashboard/courses/[slug]/learn`.
  * [ ] Build quiz-taking UI, admin quiz builder, and certificate download/verification page.
* **Definition of Done:** Admins can upload large video lessons and quizzes; enrolled students can stream protected HLS video, pass quizzes, and download completion certificates.

---

## Milestone 10: Auth Expansion, Malware Scanning & Document Pipeline

* **Objective:** Strengthen account security, add social sign-in, and automate document scanning and CV data extraction.
* **Dependencies:** Milestone 8.
* **Backend & Worker Tasks:**
  * [ ] Add **OAuth2 / OIDC** login (Google and LinkedIn) with account linking and existing JWT + HttpOnly refresh token issuance.
  * [ ] Add **2FA / MFA (TOTP)** enforcement option for `ADMIN` and `SUPER_ADMIN` staff accounts.
  * [ ] Integrate **ClamAV sidecar** + ARQ async scan job after `/confirm` (Phase 8.3), transitioning files `PENDING_SCAN` → `VERIFIED` / `QUARANTINED`.
  * [ ] Build **Async CV Parsing** pipeline (ARQ worker + NLP/LLM extraction) to pre-fill candidate education, experience, and skills from uploaded PDFs.
  * [ ] Expand document support beyond CVs to **certificates and portfolios** (`candidate_documents`).
* **Frontend Tasks:**
  * [ ] Add Google/LinkedIn buttons to `/login` and `/register`, plus TOTP enrollment/challenge UI for admin staff.
  * [ ] Show scan status badges on uploaded CVs and a "Review parsed profile data" confirmation step for candidates.
* **Definition of Done:** Admin accounts can require TOTP MFA, OAuth sign-in works end-to-end, uploaded files are malware-scanned asynchronously, and candidates can auto-populate profiles from uploaded CVs.

---

## Milestone 11: Commerce & Hiring Workflow Expansion

* **Objective:** Support international payments, promotional pricing, job alerts, and direct candidate–admin communication.
* **Dependencies:** Milestone 8.
* **Backend Tasks:**
  * [ ] Implement **Stripe `PaymentGateway` adapter** (checkout sessions + webhook signature verification + refund handling) alongside eSewa, Khalti, and Manual Bank.
  * [ ] Add **Discount Coupons & Promo Codes** (`coupons`, `coupon_redemptions` with usage limits, expiry, and percentage/fixed discounts).
  * [ ] Add **Job Alerts & Email Digests** (saved search criteria + daily/weekly ARQ digest emails).
  * [ ] Add **In-Platform Candidate–Admin Messaging** tied to `job_applications`, plus **Interview Scheduling** calendar invites (`.ics` / Google Calendar integration).
* **Frontend Tasks:**
  * [ ] Add Stripe checkout option and coupon code input to `/courses/[slug]/checkout`, plus admin coupon management.
  * [ ] Build candidate job-alert preferences and application message thread UI in `/dashboard/applications` and `/admin/applications`.
* **Definition of Done:** International users can pay via Stripe with promo codes, candidates receive automated job digests, and admins can message/schedule interviews directly inside the ATS.

---

## Milestone 12: Scale, Search Engine & Governance Automation

* **Objective:** Prepare the platform for Stage 2 traffic (50k–500k+ MAU) and automate privacy/compliance workflows.
* **Dependencies:** Milestones 8–11.
* **Infrastructure & Backend Tasks:**
  * [ ] **Stage 2 Scaling (Phase 10.1):** Add **PgBouncer** connection pooling, a **PostgreSQL read replica** for read-heavy job search/catalog queries, and 2+ stateless FastAPI/Next.js instances behind a load balancer.
  * [ ] **Dedicated Search Engine (if PostgreSQL FTS saturates):** Introduce **Meilisearch or OpenSearch** synced via ARQ outbox/events for faceted job and course search.
  * [ ] **Self-Service Data Export:** Async ARQ job generating a password-protected/presigned **GDPR-style ZIP archive** of a user's profile, applications, CVs, orders, and consent history.
  * [ ] **Automated Retention Purge Jobs:** Scheduled ARQ cron anonymizing/purging expired tokens, stale `audit_logs` beyond retention policy, and soft-deleted records past legal hold.
* **Frontend Tasks:**
  * [ ] Add "Download My Data" request/status UI in `/dashboard/privacy`.
* **Definition of Done:** Read traffic scales horizontally via read replica + search index, and users can self-serve full data exports while retention policies run automatically.
