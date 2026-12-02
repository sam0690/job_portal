# Architecture Specification — Admin-Managed Job & Course Portal

> **Document Status:** Phase 12 (Complete Architecture Specification — Ready for Sign-Off & Implementation)
>
> **Operating Model:** Centrally Admin-Managed Portal (No external employer/recruiter self-service or multi-tenant employer dashboards)
>
> **Target Stack:** Next.js (TypeScript) · FastAPI (Python) · PostgreSQL · Backblaze B2

## Phase 1: Requirements Analysis

### 1.1 Product Vision & Operating Model

We are building a production-grade career platform combining two core verticals under a single, centrally operated administration:

1. **Job Portal:** Internal staff curate, publish, and manage job vacancies on behalf of hiring companies. Candidates discover jobs, maintain structured profiles with versioned PDF CVs, apply, and track application status.

2. **Course & Learning Platform:** Internal staff publish free and paid courses. Users browse, purchase, enroll, access course materials, and track progress.

**Key Architectural Simplification (Admin-Managed Scope):**
Eliminating external employer/recruiter accounts removes multi-tenant row-level isolation complexity, external job moderation queues, and company-team RBAC. **Companies** and **Course Instructors** are modeled strictly as **admin-managed content entities**, not authenticated platform tenants.

### 1.2 Actors & Identity Model

We will use a **Unified User Identity Model** rather than separate user tables for candidates and students. A single registered user can apply for jobs, purchase courses, or both.

| Actor | Authentication | Scope & Responsibilities | 
| ----- | ----- | ----- | 
| **Anonymous Visitor** | Unauthenticated | Browse public job listings, SEO job detail pages, company info pages, and public course catalog. | 
| **Registered User (Candidate / Student)** | Authenticated (Standard Role) | Manage candidate profile, upload/version PDF CVs, bookmark & apply to jobs, track applications, manage privacy/consent preferences, purchase & enroll in courses, access enrolled content. | 
| **Internal Staff (Admin)** | Authenticated (Staff Role + Granular Permissions) | Create/edit/publish/expire/archive jobs and company profiles; review applications and update statuses; view candidate profiles/CVs (audited); create/manage courses, modules, lessons, and enrollments; view analytics. | 
| **Super Admin** | Authenticated (Superuser Role) | Full system access, including managing internal staff accounts, assigning staff permissions, configuring platform settings, and handling compliance/data-deletion requests. | 

### 1.3 Core Use Cases

#### A. Candidate & Job Discovery

* **UC-01:** Visitor searches and filters published jobs by keyword, category, location, job type, experience level, and salary range.

* **UC-02:** Candidate registers, verifies email, and builds a structured profile (contact info, education, experience, skills, preferences).

* **UC-03:** Candidate uploads multiple PDF CVs (and versioned updates), sets a default CV, and manages document deletion.

* **UC-04:** Candidate bookmarks jobs and submits a job application using a specific uploaded CV snapshot.

* **UC-05:** Candidate tracks application status history (e.g., `Submitted` → `Under Review` → `Shortlisted` → `Interview` → `Hired` / `Rejected`).

* **UC-06:** Candidate explicitly grants or revokes consent for future recruitment outreach (separate from active job applications).

#### B. Internal Admin Operations (Jobs & Candidates)

* **UC-07:** Admin creates and manages company content profiles (name, logo, description, website, location).

* **UC-08:** Admin manages the full job lifecycle: `Draft` → `Scheduled` / `Published` → `Expired` → `Archived`.

* **UC-09:** Admin reviews applicants for a vacancy, accesses authorized CVs via short-lived secure links, and updates application statuses with audit logging.

* **UC-10:** Admin searches the candidate pool for future opportunities (strictly filtered to candidates with active recruitment outreach consent).

#### C. Courses & Commerce

* **UC-11:** Admin creates courses with metadata, instructor info, pricing, curriculum (modules/lessons), thumbnails, and downloadable documents.

* **UC-12:** User enrolls in a free course immediately, or initiates checkout for a paid course via a decoupled payment gateway adapter.

* **UC-13:** System verifies payment server-side via webhook/verification API (never trusting frontend redirects), creates an enrollment, and unlocks course content.

* **UC-14:** Student accesses enrolled course materials and tracks lesson completion progress.

### 1.4 MVP vs. Post-MVP Scope

| Domain | MVP (Launch Scope) | Post-MVP (Future Scope) | 
| ----- | ----- | ----- | 
| **Auth & Users** | Email/password auth, email verification, password reset, JWT + HttpOnly refresh tokens, Admin RBAC. | OAuth (Google/LinkedIn), 2FA/MFA for Admin staff. | 
| **Jobs** | Full admin CRUD, lifecycle states, PostgreSQL Full-Text Search + filters, SEO pages, bookmarks, featured jobs, basic view counts. | Dedicated search engine (Meilisearch/OpenSearch), job alerts/digests, advanced engagement analytics. | 
| **CV & Documents** | Private Backblaze B2 storage, presigned uploads/downloads, PDF validation (MIME + magic bytes + size), multiple CVs/versions. | Automated CV parsing (LLM/NLP extraction), ClamAV async malware scanning pipeline, additional document types (certificates, portfolios). | 
| **Applications** | Apply with selected CV, duplicate prevention, status transitions, status history, email notifications. | In-platform candidate–admin messaging, interview scheduling calendar integration. | 
| **Courses & Commerce** | Course catalog, modules/lessons (text + downloadable docs), free & paid checkout, Nepal gateways (eSewa/Khalti) via adapter pattern, basic progress tracking. | Streaming video delivery (HLS/DRM via Bunny/Cloudflare Stream), quizzes, automated PDF certificates, discount coupons, Stripe/international payments. | 
| **Privacy & Governance** | Explicit consent versioning, audit logs for admin CV access, account deletion workflow. | Automated self-service GDPR-style data export (ZIP), automated retention purge jobs. | 

### 1.5 Functional & Non-Functional Requirements Summary

* **Security:** Zero public URLs for CVs; short-lived presigned URLs (60–300s); strict rate limiting; OWASP Top 10 mitigations.

* **Privacy:** Immutable audit logs for all admin CV views/downloads; explicit opt-in consent for future recruitment outreach.

* **Performance & SEO:** SSR/ISR in Next.js with `JobPosting` JSON-LD structured data; API p95 latency < 250ms for standard reads.

* **Scalability & Maintainability:** Stateless FastAPI modular monolith; PostgreSQL primary source of truth with Alembic migrations; automated daily backups.

### 1.6 Confirmed Baseline Decisions (ADRs)

To maintain architectural consistency moving forward, we adopt the following production-grade defaults:

* **ADR-01 (Course Content at Launch):** MVP courses support rich text lessons and downloadable PDFs/documents stored in Backblaze B2. Lesson schema includes a `content_type` and external `media_url`/`provider` hook to plug in video streaming (e.g., Bunny Stream or Cloudflare Stream) in Phase 2 without schema redesign.

* **ADR-02 (Initial Payment Gateways):** Implement a decoupled `PaymentGateway` interface with initial adapters for **eSewa** and **Khalti** (plus an optional admin-verified manual bank transfer flow).

* **ADR-03 (CV Deletion vs. Active Applications):** Deleting a CV removes it from the candidate's active CV library (`soft_delete`), but preserves access for historical job applications until the candidate deletes their account or the retention period expires.

* **ADR-04 (Registration Gate):** Candidates must register and authenticate to apply for jobs. No "guest apply." This guarantees clean CV versioning, application tracking, duplicate prevention, and verifiable consent records.

* **ADR-05 (Backblaze B2 Hybrid Presigned Uploads):** Direct browser-to-B2 uploads use **Single-Part Presigned `PUT`** for files up to **25 MB** (all CVs, cover letters, thumbnails, and course PDFs) to avoid B2's 5 MB minimum part-size overhead and orphaned-part leaks. **Presigned Multipart Uploads** are reserved for files **greater than 25 MB** (e.g., Phase 2 course videos or large archives), paired with a B2 bucket lifecycle rule to abort incomplete multipart uploads after 24 hours.

## Phase 2: Architecture Overview

### 2.1 Recommended Architecture: Modular Monolith

We will build the backend as a **Modular Monolith** in FastAPI, paired with a **Next.js (App Router)** frontend.

#### Why a Modular Monolith?

1. **Transactional Integrity (ACID):** Critical workflows—such as verifying a payment and creating a course enrollment, or submitting a job application and recording its initial status history—require atomic PostgreSQL transactions. A monolith handles this natively without distributed sagas or two-phase commits.

2. **Operational Simplicity:** A single backend deployment unit, one database, one CI/CD pipeline, and straightforward local development via Docker Compose.

3. **Clear Extraction Path:** By enforcing strict module boundaries in code (each domain module owns its tables, schemas, and services), any high-load component (e.g., CV parsing or search) can be extracted into a separate worker or service later if traffic ever justifies it.

#### Tradeoffs Accepted

* **Discipline Required:** Without physical network boundaries, developers could accidentally import ORM models across unrelated modules. We will mitigate this by defining clear service interfaces and enforcing module boundaries in code reviews and linting.

* **Unified Scaling:** The entire API scales horizontally together rather than per-module. For a job & course portal, this is an advantage rather than a bottleneck—stateless FastAPI containers scale cheaply behind a reverse proxy.

### 2.2 System Architecture Diagram

```mermaid
flowchart TB
    subgraph Clients["Clients & Crawlers"]
        Browser["Web Browser (Candidate / Student / Admin)"]
        Crawler["Search Engine Crawlers (Googlebot / SEO)"]
    end

    subgraph Edge["Edge / Reverse Proxy"]
        Proxy["Nginx / Cloudflare (HTTPS, WAF, Rate Limiting, Caching)"]
    end

    subgraph AppLayer["Application Layer (Docker Containers)"]
        NextJS["Next.js App Router\n(SSR/ISR Public Pages + Client Dashboards)"]
        FastAPI["FastAPI Modular Monolith\n(REST API + Auth + Business Logic)"]
        Worker["Background Worker (ARQ)\n(Emails, Job Expiration, B2 Cleanup)"]
    end

    subgraph DataLayer["Data & State Layer"]
        Postgres[("PostgreSQL 16\n(Primary Source of Truth + FTS)")]
        Redis[("Redis 7\n(Cache + Rate Limit + ARQ + View Buffer + Locks)")]
    end

    subgraph External["External Managed Services"]
        B2Private[("Backblaze B2 — Private Bucket\n(CVs & Paid Course Docs)")]
        B2Public[("Backblaze B2 — Public/CDN Bucket\n(Company Logos & Thumbnails)")]
        Email["Transactional Email\n(SES / Resend / Postmark)"]
        Payments["Payment Gateways\n(eSewa / Khalti)"]
    end

    Browser -->|HTTPS| Proxy
    Crawler -->|HTTPS| Proxy

    Proxy -->|UI & SSR Pages| NextJS
    Proxy -->|/api/v1/*| FastAPI

    NextJS -->|Server-Side Fetch (Public Jobs/Courses)| FastAPI
    Browser -.->|Direct Presigned PUT/GET (CVs & Docs)| B2Private
    Browser -.->|Public Assets via CDN| B2Public

    FastAPI -->|SQLAlchemy Async| Postgres
    FastAPI -->|Cache / RL / Views / Locks / Enqueue| Redis
    FastAPI -->|S3 API: Presigned URLs & Metadata| B2Private
    FastAPI -->|S3 API: Upload Assets| B2Public
    FastAPI -->|Server-to-Server Verify| Payments
    Payments -->|Webhooks / Callbacks| Proxy

    Worker -->|Dequeue Jobs| Redis
    Worker -->|DB Updates| Postgres
    Worker -->|Cleanup Orphaned Files| B2Private
    Worker -->|Send Emails| Email
```

### 2.3 Backend Module Boundaries

The FastAPI monolith is divided into **12 cohesive domain modules**. Each module owns its database models, Pydantic schemas, business services, and API routers.

| Module | Owned Responsibilities | Allowed Dependencies | 
| ----- | ----- | ----- | 
| **`auth`** | Registration, login, JWT issuance, refresh token rotation, email verification, password reset. | `users`, `notifications`, `audit` | 
| **`users`** | Core user identity, roles (`USER`, `ADMIN`, `SUPER_ADMIN`), staff permission assignments, account deletion. | `audit` | 
| **`candidates`** | Candidate profile, education, experience, skills, preferences, recruitment consent records. | `users`, `audit` | 
| **`documents`** | File metadata, Backblaze B2 S3 integration, presigned upload/download URLs, PDF validation, CV versioning. | `users`, `audit` | 
| **`companies`** | Admin-managed company profiles (name, logo, description, website, location). | `documents` (for logos) | 
| **`jobs`** | Job CRUD, lifecycle state machine (`Draft` → `Published` → `Expired` → `Archived`), categories, search/FTS, bookmarks, view tracking. | `companies`, `audit` | 
| **`applications`** | Job applications, duplicate prevention, CV snapshot linking, status transitions, status history. | `jobs`, `candidates`, `documents`, `notifications`, `audit` | 
| **`courses`** | Admin-managed courses, instructors (content), modules, lessons, downloadable materials. | `documents`, `audit` | 
| **`commerce`** | Orders, payment gateway adapters (eSewa/Khalti), webhook verification, idempotency, refunds. | `courses`, `users`, `notifications`, `audit` | 
| **`enrollments`** | Course access control, enrollment records, lesson progress tracking. | `courses`, `commerce`, `users` | 
| **`notifications`** | Email templates, notification dispatch (enqueued to worker), delivery logs. | External Email Provider | 
| **`audit`** | Immutable append-only audit log for sensitive actions (admin CV views, status changes, role edits, deletions). | None (leaf module) | 

**Boundary Rule:** Cross-module reads/writes must go through the target module's **Service layer** (or read-only query helpers), never by mutating another module's ORM tables directly.

### 2.4 Communication & Data Flow Patterns

1. **Public SEO Pages (Next.js SSR/ISR → FastAPI):**

   * Public job listings, job detail pages (`/jobs/[slug]`), and course catalog pages are rendered on the server in Next.js using Server Components.

   * Next.js fetches public data from FastAPI over the internal Docker network, attaches `JobPosting` / `Course` JSON-LD structured data, and caches responses with short revalidation windows (ISR) for fast TTFB and strong SEO.

2. **Authenticated Dashboards (Browser → FastAPI):**

   * Candidate, Student, and Admin dashboards communicate directly with FastAPI via `/api/v1/*`.

   * **Auth Strategy:** Short-lived JWT Access Token (15 mins) + `HttpOnly`, `Secure`, `SameSite=Lax` Refresh Token Cookie (7–30 days) stored hashed in PostgreSQL for instant revocation.

3. **File Storage (Browser ↔ Backblaze B2 via Presigned URLs):**

   * **Private Bucket (CVs & Paid Course Docs):** Files never pass through Next.js and do not block FastAPI workers during upload/download. FastAPI authorizes the request and issues a short-lived presigned S3 URL directly to Backblaze B2.

   * **Public Bucket (Company Logos & Course Thumbnails):** Served via a CDN (e.g., Cloudflare in front of Backblaze B2) to minimize egress costs and maximize page load speed.

4. **Payments (Server-to-Server Verification):**

   * Frontend initiates checkout via FastAPI → FastAPI creates a `PENDING` order and returns gateway parameters → User completes payment on eSewa/Khalti → Gateway redirects user AND/OR sends webhook → FastAPI verifies transaction status directly with the gateway's server-to-server API before marking the order `PAID` and creating the `Enrollment`.

### 2.5 Infrastructure & Asynchronous Processing Strategy

To avoid overengineering while still being production-ready:

* **PostgreSQL 16** is our primary source of truth, handling relational data, full-text search (`tsvector` + `pg_trgm`), and transactional integrity.

* **Redis + ARQ (Async Redis Queue):** Rather than introducing heavy Celery + RabbitMQ infrastructure, we use a single lightweight **Redis 7** instance for five strictly scoped production workloads (detailed in [Redis Architecture](#redis-architecture)):

  1. **Public API Response Caching:** Short-TTL caching for public jobs, categories, and course catalog endpoints only (never PII, CVs, or payment state), with explicit invalidation on admin mutations.

  2. **Distributed Rate Limiting:** Stacked burst + sustained windows protecting auth endpoints, public job search anti-scraping, CV upload requests, and job applications.

  3. **Reliable Background Jobs via ARQ** (native `asyncio` Python worker):

     * Sending transactional emails with automatic retries (verification, password reset, application confirmation, purchase receipt).

     * Scheduled cron tasks: auto-expiring jobs past their `expires_at` timestamp, cleaning up orphaned `PENDING` B2 uploads older than 24 hours, and flushing buffered job view counts to PostgreSQL.

  4. **Job View-Count Write-Behind Buffering:** High-frequency `INCR` counters in Redis flushed periodically to PostgreSQL via ARQ.

  5. **Payment Webhook Idempotency Locks:** Short-lived distributed locks serializing concurrent gateway callbacks ahead of PostgreSQL `SELECT ... FOR UPDATE`.

## Phase 3: Database Design

### 3.1 PostgreSQL Design Conventions

To ensure consistency, performance, and painless migrations across all tables:

1. **Primary Keys:** Use `UUID` (`UUIDv7` generated in Python for time-ordered B-Tree index locality and non-guessable public IDs).

2. **Timestamps:** Always use `TIMESTAMPTZ` (UTC). Every core entity includes `created_at` and `updated_at`.

3. **Enums vs. `VARCHAR` + `CHECK`:** Use `VARCHAR(50)` with explicit `CHECK (status IN (...))` constraints instead of native PostgreSQL `ENUM` types.

4. **Money / Currency:** Store monetary amounts as `NUMERIC(12, 2)` alongside `currency CHAR(3) DEFAULT 'NPR'`.

5. **Soft Delete vs. Hard Delete:**

   * **Soft Delete (`deleted_at TIMESTAMPTZ`):** Used for `users`, `candidate_cvs`, `jobs`, `companies`, and `courses`.

   * **Hard Delete:** Used for ephemeral/non-audited records (`refresh_tokens`, `verification_tokens`, `saved_jobs`, `candidate_skills`).

   * **Immutable (Append-Only):** `audit_logs`, `application_status_history`, `consent_records`, and `payment_transactions`.

### 3.2 Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    users ||--o{ refresh_tokens : has
    users ||--o{ user_permissions : has
    users ||--o| candidate_profiles : owns
    users ||--o{ consent_records : grants
    users ||--o{ files : uploads
    users ||--o{ saved_jobs : bookmarks
    users ||--o{ job_applications : submits
    users ||--o{ orders : places
    users ||--o{ enrollments : holds
    users ||--o{ audit_logs : triggers

    candidate_profiles ||--o{ candidate_educations : has
    candidate_profiles ||--o{ candidate_experiences : has
    candidate_profiles ||--o{ candidate_skills : has
    skills ||--o{ candidate_skills : referenced_by

    candidate_profiles ||--o{ candidate_cvs : owns
    files ||--o| candidate_cvs : backs

    companies ||--o{ jobs : features
    job_categories ||--o{ jobs : categorizes
    jobs ||--o{ job_skills : requires
    skills ||--o{ job_skills : referenced_by
    jobs ||--o{ saved_jobs : bookmarked_in
    jobs ||--o{ job_applications : receives
    jobs ||--o{ job_daily_stats : tracks

    candidate_cvs ||--o{ job_applications : attached_to
    job_applications ||--o{ application_status_history : logs

    courses ||--o{ course_modules : contains
    course_modules ||--o{ course_lessons : contains
    course_lessons ||--o{ course_resources : attaches
    files ||--o{ course_resources : backs

    courses ||--o{ orders : purchased_in
    orders ||--o{ payment_transactions : paid_via
    orders ||--o| enrollments : unlocks
    courses ||--o{ enrollments : grants_access
    enrollments ||--o{ lesson_progress : tracks
    course_lessons ||--o{ lesson_progress : completed_in
```

### 3.3 Core Schema Specification (MVP Tables)

#### Group A: Identity, Authentication & Admin RBAC

1. **`users`**: `id (UUID PK)`, `email (CITEXT UNIQUE NOT NULL)`, `password_hash (TEXT NOT NULL)`, `full_name`, `phone`, `role ('USER'|'ADMIN'|'SUPER_ADMIN')`, `is_active`, `email_verified_at`, `last_login_at`, `deleted_at`, `created_at`, `updated_at`. Partial unique index on `email WHERE deleted_at IS NULL`.

2. **`user_permissions`**: `(user_id, permission)` composite PK, `granted_by`, `created_at`.

3. **`refresh_tokens`**: `id`, `user_id`, `token_hash (UNIQUE)`, `family_id`, `expires_at`, `revoked_at`, `user_agent`, `ip_address`, `created_at`.

4. **`verification_tokens`**: `id`, `user_id`, `token_hash (UNIQUE)`, `purpose ('EMAIL_VERIFY'|'PASSWORD_RESET')`, `expires_at`, `used_at`, `created_at`.

#### Group B: Candidates, Profiles & Consent

5. **`candidate_profiles`**: `user_id (PK, FK -> users.id)`, `headline`, `summary`, `location`, `years_of_experience`, `expected_salary_min/max`, `preferred_job_type`, `linkedin_url`, `portfolio_url`, `is_open_to_work`, `profile_completeness`, `created_at`, `updated_at`.

6. **`candidate_educations`** & **`candidate_experiences`**: Normalized career history tables indexed on `(candidate_id, start_date DESC)`.

7. **`skills`** & **`candidate_skills`**: Canonical skill taxonomy + join table.

8. **`consent_records`** (Append-Only): `id`, `user_id`, `consent_type ('RECRUITMENT_OUTREACH'|'PRIVACY_POLICY'|'TERMS_OF_SERVICE')`, `policy_version`, `granted`, `ip_address`, `user_agent`, `created_at`.

#### Group C: File Metadata & CV Management (Backblaze B2)

 9. **`files`**: `id`, `uploaded_by`, `bucket_type ('PRIVATE'|'PUBLIC')`, `storage_key (UNIQUE)`, `original_filename`, `content_type`, `size_bytes`, `sha256_checksum`, `upload_status ('PENDING'|'VERIFIED'|'FAILED'|'DELETED')`, `created_at`, `verified_at`, `deleted_at`.

10. **`candidate_cvs`**: `id`, `candidate_id`, `file_id (UNIQUE FK)`, `title`, `version_number`, `is_default`, `deleted_at`, `created_at`. Partial unique index `uq_candidate_default_cv` on `(candidate_id) WHERE is_default = TRUE AND deleted_at IS NULL`.

#### Group D: Companies & Jobs (Admin-Managed)

11. **`companies`**: `id`, `name`, `slug (UNIQUE)`, `logo_file_id`, `industry`, `website_url`, `location`, `description`, `deleted_at`, `created_at`, `updated_at`.

12. **`job_categories`**: `id`, `name`, `slug (UNIQUE)`, `parent_id`.

13. **`jobs`**: `id`, `slug (UNIQUE)`, `title`, `company_id`, `category_id`, `created_by`, `description_html`, `requirements_html`, `responsibilities_html`, `location`, `work_mode`, `job_type`, `experience_level`, `salary_min/max/currency`, `is_salary_visible`, `status ('DRAFT'|'SCHEDULED'|'PUBLISHED'|'EXPIRED'|'ARCHIVED')`, `is_featured`, `published_at`, `expires_at`, `search_vector (TSVECTOR STORED)`, `views_count`, `applications_count`, `deleted_at`, `created_at`, `updated_at`. Indexed with `GIN (search_vector)` and `GIN (title gin_trgm_ops)`.

14. **`job_skills`**, **`saved_jobs`**, & **`job_daily_stats`**.

#### Group E: Job Applications

15. **`job_applications`**: `id`, `job_id`, `candidate_id`, `cv_id`, `cover_letter`, `status`, `internal_notes`, `created_at`, `updated_at`. `UNIQUE (job_id, candidate_id)`.

16. **`application_status_history`** (Append-Only): `id`, `application_id`, `from_status`, `to_status`, `changed_by`, `note`, `created_at`.

#### Group F: Courses, Commerce & Enrollments

17. **`courses`**, **`course_modules`**, **`course_lessons`**, & **`course_resources`**.

18. **`orders`** & **`payment_transactions`** (with `idempotency_key UNIQUE` and `raw_response JSONB`).

19. **`enrollments`** (`UNIQUE (user_id, course_id)`) & **`lesson_progress`**.

#### Group G: Governance & Audit

20. **`audit_logs`** (Append-Only): `id`, `actor_id`, `action`, `resource_type`, `resource_id`, `metadata (JSONB)`, `ip_address`, `created_at`.

### 3.4 Migration Strategy (Alembic + PostgreSQL)

1. **Tooling:** **Alembic** integrated with SQLAlchemy 2.x async metadata.

2. **Zero-Downtime Discipline:** Set `lock_timeout = '5s'`, use `CREATE INDEX CONCURRENTLY` for large tables, and follow Expand-and-Contract for destructive schema changes.

3. **Seeding:** Separate idempotent Python seed scripts for `SUPER_ADMIN`, categories, and base skills.

## Phase 4: Security Architecture

### 4.1 Authentication & Session Management

* **Password Security:** **Argon2id** (`pwdlib` / `argon2-cffi`), minimum 10-character passwords.

* **Dual-Token Pattern:** Short-lived JWT Access Token (**15 min**, stored in memory on Next.js) + Opaque 256-bit Refresh Token (**14 days** for `USER`, **24 hours** for `ADMIN`) in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie with **rotation & reuse detection** (`family_id`).

* **Account Lifecycle:** Email verification required before applying or purchasing; password reset returns generic `200 OK` and revokes all active refresh tokens.

### 4.2 Authorization & Admin RBAC

* **Role + Permission Layer:** `USER` (standard), `ADMIN` (granular permissions via `user_permissions`, e.g., `jobs:write`, `applications:read`, `candidates:view_cv`, `courses:write`, `orders:manage`, `audit:read`), `SUPER_ADMIN` (full access + staff management).

* **Resource-Level Ownership:** `USER` mutations/reads strictly enforce `resource.user_id == current_user.id`. Paid course resources require `is_preview == True` or an `ACTIVE` enrollment.

### 4.3 Candidate Privacy & Secure CV Access

* **Zero Public URLs:** Private Backblaze B2 bucket with public access disabled.

* **Access Gate:** Only the CV owner or an `ADMIN` with `candidates:view_cv` can request a **60–120s presigned GET URL**. Talent-pool access requires active `RECRUITMENT_OUTREACH` consent. Every admin CV download synchronously writes an `audit_logs` record.

### 4.4 File Upload Hardening

* Pre-upload intent validation (max 5 MB for CVs, 20 MB for course PDFs; `application/pdf` only).

* Post-upload verification via `HeadObject` + byte-range magic bytes check (`%PDF-`) + SHA-256 checksum before transitioning `files.upload_status` from `PENDING` to `VERIFIED`.

### 4.5 API, Web & Anti-Scraping Security

* Redis distributed rate limits with stacked burst + sustained windows (auth: 5/min & 20/hr/IP, public job search anti-scraping: 30/10s & 120/min/IP, CV upload requests: 5/min & 20/hr/user, job applications: 5/min & 30/hr/user, CV downloads: 20/min/user).

* Server-side HTML sanitization with **`nh3`** for all rich-text fields.

* Strict CORS, `Origin` checks on cookie endpoints, parameterized SQLAlchemy queries, and security headers (`HSTS`, `CSP`, `X-Frame-Options: DENY`).

### 4.6 Privacy Governance, Consent & Data Retention

* Explicit, versioned opt-in in `consent_records` separates active job applications from future recruitment outreach.

* Account deletion anonymizes `users`, deletes profiles/CVs, enqueues B2 object deletion, and retains anonymized financial/audit records.

## Phase 5: Backend Design (FastAPI)

### 5.1 Architectural Pattern: Feature-First Modular Monolith

We organize the codebase by **domain module**. Each module encapsulates its own models, Pydantic schemas, business services, and FastAPI routers.

### 5.2 Recommended FastAPI Directory Structure

```text
backend/
├── alembic/
│   ├── versions/                  # Auto-generated & reviewed SQL migrations
│   └── env.py                     # Async Alembic environment importing all models
├── alembic.ini
├── pyproject.toml                 # uv / ruff / mypy / pytest configuration
├── Dockerfile
├── src/
│   └── app/
│       ├── main.py                # FastAPI app factory, lifespan, middleware, router mounting
│       ├── core/                  # Cross-cutting infrastructure (no business logic)
│       │   ├── config.py          # pydantic-settings typed configuration
│       │   ├── database.py        # AsyncEngine, async_sessionmaker, Base, get_db()
│       │   ├── redis.py           # fastapi-redis-sdk lifespan pool + redis.asyncio client & ARQ pool
│       │   ├── rate_limit.py      # Stacked burst + sustained rate_limit dependencies
│       │   ├── security.py        # Argon2id hashing, JWT encode/decode, opaque tokens
│       │   ├── exceptions.py      # AppError hierarchy & FastAPI exception handlers
│       │   ├── logging.py         # structlog JSON logging + request_id contextvar
│       │   ├── pagination.py      # Shared Page[T] / PaginationParams schemas
│       │   ├── storage.py         # Backblaze B2 S3 client (presigned PUT/GET/Head/Delete)
│       │   └── sanitizer.py       # nh3 HTML allowlist sanitizer
│       ├── modules/               # 12 cohesive domain modules
│       │   ├── auth/
│       │   ├── users/
│       │   ├── candidates/
│       │   ├── documents/
│       │   ├── companies/
│       │   ├── jobs/
│       │   ├── applications/
│       │   ├── courses/
│       │   ├── commerce/
│       │   ├── enrollments/
│       │   ├── notifications/
│       │   └── audit/
│       └── workers/               # ARQ background worker entrypoint
│           ├── main.py            # WorkerSettings (functions + cron_jobs)
│           └── tasks.py           # send_email, expire_jobs, cleanup_orphaned_files, flush_job_views
└── tests/
    ├── conftest.py                # Async test DB fixture, TestClient, auth helpers
    ├── unit/
    └── integration/
```

### 5.3 Layer Responsibilities & Pragmatic Design Decisions

| Layer | File | Responsibility | Strict Rules | 
| ----- | ----- | ----- | ----- | 
| **API / Transport** | `router.py` | HTTP routing, status codes, dependency injection, calling services, returning Pydantic schemas. | Zero SQL queries; zero business rules; never return raw ORM objects. | 
| **DTO / Validation** | `schemas.py` | Pydantic v2 request/response models with field constraints. | Separate `Create`, `Update`, `PublicResponse`, and `AdminResponse` schemas. | 
| **Business Logic** | `service.py` | Domain rules, state machine validation, resource ownership checks, transaction commits, audit log writes, enqueuing background jobs. | Accepts `AsyncSession` and domain inputs; raises typed `AppError` subclasses. | 
| **Complex Queries** | `queries.py` | Optional per-module file for heavy read queries (PostgreSQL FTS, analytics). | Keeps `service.py` readable without boilerplate repositories. | 
| **Persistence** | `models.py` | SQLAlchemy 2.x declarative ORM models, constraints, and indexes. | All relationships default to `lazy="raise"` to prevent N+1 queries. | 

### 5.4 ORM, Database Session & Background Jobs

* **ORM:** SQLAlchemy 2.x (Async) + `asyncpg` + Alembic. Direct session usage in services.

* **Redis Integration:** **`fastapi-redis-sdk`** manages the FastAPI lifespan connection pool, DI-based public response caching/eviction, and `rate_limit` dependencies, paired with **`redis.asyncio`** for custom `INCR`/`GETDEL` view-count buffers and `SET NX EX` webhook locks.

* **Background Worker:** **ARQ (Async Redis Queue)** sharing the `asyncio` event loop for email dispatch, scheduled job expiration, orphaned B2 file cleanup, and periodic job view-count flushing.

## Redis Architecture

Redis 7 acts as a pragmatic, single-instance operational store alongside PostgreSQL 16 (our source of truth). To keep the modular monolith simple and predictable, Redis usage is strictly bounded to **five scoped workloads**—never used as a primary database or for storing unrecoverable state.

### 1. Five Scoped Redis Workloads

| Workload | Scope & Rules | Invalidations / Lifecycle |
| :--- | :--- | :--- |
| **1. Public API Response Caching (`cache:`)** | **Public read-only endpoints only:** published job listings/details, job categories, and public course catalog. **Never cache PII, candidate profiles, CVs/presigned URLs, or order/payment state.** | Short TTLs (**60s–300s**) plus **explicit cache eviction** in admin mutation services (create, update, publish, expire, archive). |
| **2. Distributed Rate Limiting (`rl:`)** | **Stacked burst + sustained windows** to stop brute-force, scraping, and abuse across **auth**, **public search anti-scraping**, **CV upload requests**, and **job applications** (plus CV downloads). | Automatic window expiration via Redis key TTLs; no manual cleanup required. |
| **3. ARQ Background Job Queue (`arq:`)** | Async task dispatch (transactional emails) and scheduled cron jobs (job auto-expiration, orphaned B2 file cleanup, view-count flushing). | Managed natively by ARQ (`arq:queue`, `arq:job:*`, `arq:result:*` with short result retention). |
| **4. Job View-Count Write-Behind Buffering (`views:`)** | High-frequency `INCR` on `views:job:{job_id}` during public job detail reads, avoiding row-lock contention on PostgreSQL `jobs` rows. | Periodic ARQ cron (`flush_job_views`, e.g., every 1–5 min) atomically drains counters (`GETDEL` / pipeline) and batch-updates `jobs.view_count` in PostgreSQL. |
| **5. Payment Webhook Idempotency Locks (`lock:`)** | Short-lived distributed mutexes (`SET ... NX EX 30`) serializing concurrent duplicate eSewa/Khalti callbacks for the same transaction ID. | Auto-expires in **30s** (or explicit `DEL` in `finally`), backed by PostgreSQL `SELECT ... FOR UPDATE` and `UNIQUE (idempotency_key)`. |

#### Stacked Rate-Limit Windows (Burst + Sustained)

| Route Group | Key Dimension | Burst Window | Sustained Window |
| :--- | :--- | :--- | :--- |
| **Auth** (`/auth/login`, `/register`, `/forgot-password`) | Client IP | `5 req / 60s` | `20 req / 3600s` |
| **Public Search Anti-Scraping** (`/jobs`, `/courses`) | Client IP | `30 req / 10s` | `120 req / 60s` |
| **CV Upload Requests** (`/documents/cvs/upload-url`) | Authenticated User ID | `5 req / 60s` | `20 req / 3600s` |
| **Job Applications** (`/applications`) | Authenticated User ID | `5 req / 60s` | `30 req / 3600s` |

---

### 2. Key Naming Conventions

All Redis keys use colon-delimited namespaces (`<domain>:<entity>:<identifier>`) so memory usage, TTLs, and `SCAN`-based operations remain observable and isolated:

| Prefix | Example Key Pattern | Data Type | Typical TTL | Owner |
| :--- | :--- | :--- | :--- | :--- |
| `cache:` | `cache:jobs:list:{query_hash}`, `cache:jobs:detail:{slug}`, `cache:categories:all`, `cache:courses:list:{query_hash}` | String (JSON) | `60s–300s` | `fastapi-redis-sdk` |
| `rl:` | `rl:auth:burst:{ip}`, `rl:search:sustained:{ip}`, `rl:cv_upload:burst:{user_id}`, `rl:apply:sustained:{user_id}` | String / Counter | `10s–3600s` | `fastapi-redis-sdk` |
| `arq:` | `arq:queue`, `arq:job:{job_id}`, `arq:result:{job_id}` | List / Hash / String | Queue-managed (`keep_result=300s`) | `arq` worker & API |
| `views:` | `views:job:{job_id}` | Integer Counter | Drained every `1–5 min` | `redis.asyncio` + ARQ |
| `lock:` | `lock:webhook:{provider}:{txn_id}` | String (`"1"`) | `30s` (`NX EX`) | `redis.asyncio` |

---

### 3. FastAPI Integration (`fastapi-redis-sdk` + `redis.asyncio`)

We use **`fastapi-redis-sdk`** for standardized FastAPI lifespan pooling, dependency-injected response caching/eviction, and stacked `rate_limit` dependencies, while retaining **`redis.asyncio`** directly for custom atomic counters (`views:`) and distributed locks (`lock:`):

* **Lifespan Pool (`core/redis.py`):** Initialize the `fastapi-redis-sdk` Redis pool, `redis.asyncio.Redis` client, and ARQ `ArqRedis` pool inside FastAPI's `lifespan` context manager, closing all pools cleanly on shutdown.
* **DI-Based Caching & Eviction:** Public read routers (`jobs`, `categories`, `courses`) inject the `fastapi-redis-sdk` cache dependency with short TTLs (`60s–300s`). Admin mutation services (`create`, `update`, `publish`, `expire`, `archive`) call explicit cache eviction on the affected entity key and list namespace so stale listings clear immediately.
* **Stacked `rate_limit` Dependencies (`core/rate_limit.py`):** Compose two `fastapi-redis-sdk` `rate_limit` dependencies (burst + sustained) per route group via FastAPI `Depends(...)`.
* **Custom Counters & Locks (`redis.asyncio`):**
  * **View Buffering:** `await redis.incr(f"views:job:{job_id}")` on public job detail reads; the ARQ `flush_job_views` cron scans `views:job:*`, atomically reads and deletes each key (`GETDEL`), and performs a bulk `UPDATE jobs SET view_count = view_count + :delta` in PostgreSQL.
  * **Webhook Locks:** `acquired = await redis.set(f"lock:webhook:{provider}:{txn_id}", "1", nx=True, ex=30)` wraps payment gateway verification before opening the PostgreSQL transaction.

---

### 4. Eviction Isolation (`noeviction` vs `allkeys-lru`)

Mixing durable queue/lock state with volatile cache keys requires explicit memory-policy discipline:

* **Stage 1 — Single Redis Instance (Launch → ~50k MAU):**
  * Configure Redis with **`maxmemory-policy noeviction`** and **AOF persistence (`--appendonly yes`)**.
  * **Why `noeviction`:** Under `allkeys-lru`, a cache spike could silently evict `arq:` tasks, `views:` counters, or `lock:` keys. With `noeviction`, queue and lock keys are never dropped.
  * **Keeping `cache:` Safe under `noeviction`:** Enforce strict short TTLs (`60s–300s`) on all `cache:` keys, cache only compact public JSON payloads (never unbounded blobs), and alert when Redis memory exceeds 70% of `maxmemory`.
* **Stage 2 — Split Topology (High Cache Volume / Scale-Up):**
  * If public cache memory pressure grows, split into two dedicated Redis instances:
    1. **`redis-queue` (`noeviction` + AOF):** `arq:`, `rl:`, `views:`, `lock:`.
    2. **`redis-cache` (`allkeys-lru`, no persistence):** `cache:` only, allowing aggressive caching without risking queue/lock integrity.

---

### 5. Fail-Open Behavior & Graceful Degradation

Redis is an **acceleration and protection layer**, never a single point of failure for core reads or transactional integrity. Every Redis integration must fail open with structured warning logs (`structlog`) and short socket timeouts (e.g., `socket_connect_timeout=1.0s`, `socket_timeout=1.0s`):

| Workload | Behavior During Redis Outage / Timeout | Integrity Guarantee |
| :--- | :--- | :--- |
| **`cache:` (Public Reads)** | Catch `RedisError` / timeout → log warning → bypass cache and query PostgreSQL directly. | Core public job/course reads remain `200 OK`. |
| **`rl:` (Rate Limiting)** | Fail open (allow request through) and emit a `structlog` warning/alert. | Edge WAF (Cloudflare / Nginx) continues baseline IP throttling. |
| **`views:` (View Buffering)** | Catch `RedisError` → skip incrementing the counter; never block or fail the job detail response. | Minor view-count metric loss is acceptable; UX is unaffected. |
| **`lock:` (Webhook Locks)** | On `RedisError`, log warning and proceed directly to PostgreSQL verification. | PostgreSQL `SELECT ... FOR UPDATE` + `payment_transactions.idempotency_key` `UNIQUE` constraint still guarantees strict idempotency. |
| **`arq:` (Background Queue)** | Log enqueue failure with task payload/context; critical state transitions (e.g., order `PAID`, enrollment created) remain safely committed in PostgreSQL. | `/health/ready` reports degraded Redis so operators are alerted immediately. |

## Phase 6: Frontend Design (Next.js App Router)

### 6.1 Architectural Strategy: Hybrid SSR/ISR + Client Dashboards

1. **Public Discovery & SEO Pages (RSC + SSR/ISR):** `/jobs`, `/jobs/[slug]`, `/companies/[slug]`, `/courses`, `/courses/[slug]` fetch public data server-side over `INTERNAL_API_URL` with `JobPosting` JSON-LD and dynamic `sitemap.ts`.

2. **Authenticated Dashboards (Client Components + TanStack Query v5):** `/dashboard/*` (Candidate/Student) and `/admin/*` (Internal Admin Console with permission-gated sidebar).

### 6.2 Lean Tooling Stack

* **UI:** Tailwind CSS + shadcn/ui (Radix UI)

* **Data & Tables:** TanStack Query v5 + TanStack Table v8

* **Forms & Validation:** React Hook Form + Zod

* **Rich Text:** Tiptap (sanitized server-side via `nh3`)

* **Toasts:** Sonner

* **Auth & Types:** Same-origin `HttpOnly` refresh cookie + in-memory access token with single-flight refresh; `openapi-typescript` for zero-drift API types.

## Phase 7: API Specification

### 7.1 API Conventions, Versioning & Governance

* **URL-Based Versioning:** `/api/v1` prefix; `/api/v1/admin/*` strictly isolates internal staff endpoints.

* **Pagination & Sorting:** `?page=1&page_size=20&sort=-published_at` returning `{ "items": [...], "meta": { ... } }`.

* **Error Envelope:** `{ "error": { "code", "message", "details", "request_id" } }`.

### 7.2 Endpoint Catalog Summary

* **Auth (`/api/v1/auth`):** `register`, `login`, `refresh`, `logout`, `verify-email`, `forgot-password`, `reset-password`, `me`.

* **Candidate & CVs (`/api/v1/candidates/me/*`, `/api/v1/cvs/*`):** profile, educations, experiences, skills, consents, account deletion, `upload-url`, `confirm`, `download-url`, soft-delete.

* **Jobs & Applications (`/api/v1/jobs`, `/api/v1/saved-jobs`, `/api/v1/applications/me`):** FTS search, slug detail, bookmarks, apply, status timeline, withdraw.

* **Courses & Commerce (`/api/v1/courses`, `/api/v1/orders`, `/api/v1/payments/{provider}/*`, `/api/v1/enrollments/me`):** catalog, free enroll, paid checkout, server-to-server verify/webhook, lesson content & progress, resource presigned download.

* **Admin Console (`/api/v1/admin/*`):** analytics, companies, jobs (CRUD + publish/archive), applications (filter + status update), candidates (consent-filtered), audited CV downloads, courses, orders, staff RBAC (`SUPER_ADMIN`), and audit logs.

## Phase 8: File Storage Architecture (Backblaze B2)

### 8.1 Hybrid Presigned Upload Strategy (ADR-05)

* **Files ≤ 25 MB (MVP Default — CVs, Course PDFs, Logos, Thumbnails):** Single-Part Presigned `PUT` directly from browser to B2.

* **Files > 25 MB (Phase 2 — Course Videos / Large Archives):** Presigned Multipart Upload + B2 24-hour incomplete-multipart abort lifecycle rule.

### 8.2 Two-Bucket Topology & Naming

1. **`portal-private` (Zero Public Access):** `cvs/{user_id}/{file_id}.pdf` and `courses/{course_id}/resources/{file_id}.pdf`. Served only via 60–120s presigned `GET` URLs with `ResponseContentDisposition`.

2. **`portal-public` (Behind Cloudflare CDN — Bandwidth Alliance $0 egress):** `companies/{company_id}/logo-{file_id}.{ext}` and `courses/{course_id}/thumb-{file_id}.{ext}`.

### 8.3 Verification, Cleanup & Future Hooks

* Post-upload `/confirm` validates `HeadObject` size + `bytes=0-4` (`%PDF-`) magic bytes before marking `VERIFIED`.

* Daily ARQ cron purges `PENDING`/`FAILED` files older than 24 hours.

* Ready for Phase 2 ClamAV sidecar scanning and async CV parsing.

## Phase 9: Job and Course Business Workflows

* **Job Lifecycle:** `DRAFT` → `SCHEDULED` / `PUBLISHED` → `EXPIRED` → `ARCHIVED`, with ARQ 5-minute cron automation and SEO-preserving `200 OK` expired job pages.

* **Application Workflow:** Verified-email + verified-CV guardrails, `UNIQUE (job_id, candidate_id)` duplicate prevention, strict status transition matrix, and atomic `application_status_history` + `audit_logs` writes.

* **Course Commerce:** Decoupled `PaymentGateway` protocol (eSewa, Khalti, Manual Bank, future Stripe); server-to-server verification; `SELECT ... FOR UPDATE` row locking for webhook/callback idempotency; automatic enrollment revocation on refund.

## Phase 10: Infrastructure & Production Deployment

### 10.1 Practical Deployment Philosophy (Why NOT Kubernetes at Launch)

We will **not** start with Kubernetes. For a modular monolith serving an early-to-mid-stage job & course portal, Kubernetes introduces severe operational overhead with zero business upside.

* **Stage 1 (Launch → ~50k MAU):** Single hardened Linux VPS running **Docker Compose** (Next.js + FastAPI + ARQ Worker + Redis + Caddy/Nginx) + **Managed PostgreSQL 16** (automated snapshots + PITR) + **Cloudflare** (DNS/WAF/CDN) + **Backblaze B2**.

* **Stage 2 (50k–500k+ MAU):** 2+ stateless app servers behind a Load Balancer (or AWS ECS Fargate), **PgBouncer** connection pooling, and a PostgreSQL read replica.

* **Kubernetes Trigger:** Only if the org grows to multiple teams deploying 10+ microservices with distinct hardware profiles.

### 10.2 Production Infrastructure Topology

```mermaid
flowchart LR
    Users["Users & Crawlers"] --> CF["Cloudflare\n(DNS, WAF, SSL, CDN)"]
    CF -->|Static Assets| B2Pub[("Backblaze B2\nportal-public")]
    CF -->|HTTPS| Caddy["Caddy / Nginx\n(Reverse Proxy & TLS)"]

    subgraph AppServer["App Server (Docker Compose)"]
        Caddy -->|/| Next["Next.js\n(Standalone)"]
        Caddy -->|/api/v1/*| API["FastAPI\n(Uvicorn Workers)"]
        API <--> Redis[("Redis 7\n(Cache + RL + ARQ + Views + Locks)")]
        Worker["ARQ Worker"] <--> Redis
    end

    API -->|TLS + Pool| PG[("Managed PostgreSQL 16\n(Primary + PITR)")]
    Worker -->|TLS| PG
    API -.->|S3 Presigned URLs| B2Priv[("Backblaze B2\nportal-private")]
    Worker -->|Cleanup| B2Priv
    Worker -->|SMTP / API| Email["Resend / AWS SES"]
```

### 10.3 Containers, Secrets, Backups, CI/CD & Observability

* **Containers:** Multi-stage `python:3.12-slim` (`uv`, non-root) shared by `api` and `worker`; multi-stage `node:22-alpine` (`output: "standalone"`) for Next.js.

* **Redis Runtime Policy:** Stage 1 runs a single `redis:7-alpine` container with `--appendonly yes` and `maxmemory-policy noeviction` (protecting `arq:` and `lock:` keys while keeping `cache:` bounded via short TTLs); Stage 2 splits `redis-cache` (`allkeys-lru`) from `redis-queue` (`noeviction`) if cache memory grows.

* **Backups & DR:** RPO ≤ 15 min (PITR), RTO ≤ 1 hour, nightly encrypted `pg_dump` to `portal-db-backups` on B2, quarterly restore drills.

* **CI/CD (GitHub Actions):** PR checks (`ruff`, `mypy`, `pytest`, `eslint`, `tsc`, `vitest`, `next build`) → immutable SHA-tagged images → `alembic upgrade head` → rolling restart + `/health/ready` gate.

* **Observability:** `structlog` JSON logs, `/health/live` & `/health/ready`, **Sentry** error tracking, and **BetterStack/UptimeRobot** alerting.

## Phase 11: Testing Strategy

### 11.1 Testing Philosophy: The Pragmatic Testing Trophy

We avoid writing brittle unit tests that mock out SQLAlchemy sessions. Instead, we follow a **Pragmatic Testing Trophy** focused on high-confidence integration tests against a **real PostgreSQL 16** and **Redis** instance:

1. **Static Analysis (Fastest, 0 runtime):** `ruff`, `mypy` (strict mode on core/services), `eslint`, `tsc --noEmit`, and `openapi-typescript` contract verification.

2. **Unit Tests (Pure Logic):** State machines (job/application transitions), HTML sanitizer (`nh3`), password hashing/JWT helpers, Pydantic validators, and payment signature verification helpers.

3. **API & Database Integration Tests (Bulk of Backend Suite):** Full HTTP requests via `httpx.AsyncClient` against FastAPI + real PostgreSQL 16 + real Redis. Only **external network boundaries** (Backblaze B2 S3 calls, eSewa/Khalti HTTP APIs, Email provider) are mocked via dependency overrides or `respx`.

4. **End-to-End (E2E) Tests (Critical Journeys Only):** A lean **Playwright** suite testing the 5 highest-value user journeys across Next.js + FastAPI.

### 11.2 Recommended Testing Stack

| Layer | Tools | Purpose | 
| ----- | ----- | ----- | 
| **Backend Runner** | `pytest` + `pytest-asyncio` | Async test execution matching FastAPI's event loop. | 
| **Backend HTTP** | `httpx.AsyncClient` (`ASGITransport`) | In-process ASGI testing of full FastAPI routing, middleware, and DI. | 
| **External HTTP Mocking** | `respx` + `unittest.mock` | Stubbing eSewa/Khalti verification APIs and Backblaze B2 `boto3` S3 client. | 
| **Test Data Factories** | `factory_boy` (or custom async factories) | Clean, readable creation of Users, Jobs, CVs, Courses, and Orders. | 
| **Frontend Unit/Component** | `Vitest` + `React Testing Library` + `MSW` | Testing complex forms, Zod schemas, permission-gated UI, and hooks. | 
| **End-to-End (E2E)** | `Playwright` | Cross-stack browser verification of critical business flows. | 
| **Load Testing** | `k6` (or `Locust`) | Pre-launch stress testing of public job search and auth endpoints. | 

### 11.3 Test Isolation & Database Strategy

* **Real PostgreSQL 16 in CI & Local:** Never substitute SQLite for PostgreSQL in tests—SQLite lacks `CITEXT`, `TSVECTOR`, `pg_trgm`, `NUMERIC` precision, and `SELECT ... FOR UPDATE` row locking.

* **Fast Per-Test Isolation:** Run `alembic upgrade head` once at the start of the `pytest` session, and wrap each test in a **nested transaction (`SAVEPOINT`)** that rolls back automatically on teardown.

* **Redis Isolation:** Flush the dedicated test Redis DB (`FLUSHDB` on DB index `15`) between tests.

### 11.4 Critical Pre-Production Test Cases (Mandatory Gate)

* **Auth & RBAC:** Case-insensitive duplicate email rejection, Argon2id hashing, refresh token rotation + family revocation on reuse, password reset revoking all sessions, `403` on `/admin/*` for `USER`, `403` for `ADMIN` lacking `candidates:view_cv`, mandatory `audit_logs` on admin CV downloads.

* **Privacy & B2 Files:** Pre-upload MIME/size rejection, post-upload `%PDF-` magic-byte verification, cross-candidate CV access denial, ADR-03 soft-delete preservation for historical applications, consent-filtered admin talent pool.

* **Jobs & Applications:** Unverified email block, non-published job block, `UNIQUE (job_id, candidate_id)` duplicate block, strict status transition matrix, atomic `application_status_history` + `audit_logs`, ARQ auto-expiration.

* **Commerce & Idempotency:** Free course instant enrollment, paid resource `403` without `ACTIVE` enrollment, tampered webhook rejection, concurrent duplicate webhook idempotency (`SELECT ... FOR UPDATE`), refund revoking enrollment.

* **5 Core Playwright E2E Flows:** Candidate Apply, Admin Job & Applicant Shortlist, Free Course Progress, Paid Course Mocked Checkout, and Public Job SSR/JSON-LD SEO verification.

### 11.5 Load & Performance Baseline (`k6`)

* Public Job Search (`GET /api/v1/jobs?q=...`): 50 VUs for 5 min → **p95 < 250ms**, 0% 5xx.
* Job Detail SSR (`GET /jobs/[slug]`): 100 VUs → **p95 < 200ms**, DB CPU < 50%.
* Rate limits verified (`429 Too Many Requests` with `Retry-After`).

---

## Phase 12: Implementation Roadmap

Development is organized into **8 dependency-ordered milestones** (M0–M7). Each milestone delivers a vertically integrated, testable slice of the platform.

### Milestone 0: Foundation, Monorepo & Core Infrastructure

* **Objective:** Establish a rock-solid local development environment, CI pipeline, and shared application skeletons before writing domain logic.
* **Dependencies:** None.
* **Backend Tasks:** Initialize `backend/` with `uv`, FastAPI app factory, `pydantic-settings`, `structlog` JSON logging, `AppError` exception handlers, async SQLAlchemy 2.x + `asyncpg`, Redis/ARQ pool, and `/health/live` + `/health/ready` endpoints.
* **Frontend Tasks:** Initialize `frontend/` with Next.js (App Router, TypeScript), Tailwind CSS, shadcn/ui, TanStack Query provider, base layout, and API client wrapper.
* **Database Tasks:** Configure Alembic async environment, enable `citext` and `pg_trgm` extensions in initial migration.
* **Infrastructure Tasks:** Create `docker-compose.yml` (PostgreSQL 16, Redis 7, Mailpit, FastAPI, ARQ Worker, Next.js) and GitHub Actions CI workflow (`ruff`, `mypy`, `pytest`, `eslint`, `tsc`).
* **Testing Tasks:** Set up `pytest-asyncio` + real PostgreSQL `SAVEPOINT` fixtures and health-check integration test.
* **Definition of Done:** `docker compose up` boots the entire stack cleanly; `/health/ready` verifies DB + Redis connectivity; CI pipeline passes green on PR.

### Milestone 1: Identity, Authentication, Admin RBAC & Audit Core

* **Objective:** Deliver secure user registration, login, session management, granular admin permissions, and the append-only audit log.
* **Dependencies:** Milestone 0.
* **Features:** Register, email verification, login, silent token refresh with rotation, logout, password reset, Admin staff RBAC, audit logging.
* **Database Tasks:** Migrations for `users`, `user_permissions`, `refresh_tokens`, `verification_tokens`, `audit_logs`. Idempotent seed script for initial `SUPER_ADMIN`.
* **Backend Tasks:** Implement `users`, `auth`, `audit`, and `notifications` (email dispatch via ARQ + Mailpit) modules; `require_user`, `require_admin`, `require_permission` dependencies; Redis rate limiting on auth routes.
* **Frontend Tasks:** Build `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` pages; in-memory access token + single-flight refresh interceptor; protected route guards for `/dashboard/*` and `/admin/*`.
* **Testing Tasks:** Integration tests for Argon2id auth, refresh token reuse family revocation, password reset session invalidation, and RBAC permission boundaries.
* **Definition of Done:** Users can register, verify email via Mailpit, log in, and maintain sessions across reloads; `USER` is blocked from `/admin/*`; `SUPER_ADMIN` can assign permissions to `ADMIN` staff.

### Milestone 2: Backblaze B2 File Storage, Candidate Profiles & CVs

* **Objective:** Enable candidates to build structured profiles, manage recruitment consent, and securely upload/version/download private PDF CVs.
* **Dependencies:** Milestone 1.
* **Features:** Candidate profile, education, experience, skills, consent preferences, multi-CV upload/versioning, default CV selection, soft-delete, account deletion.
* **Database Tasks:** Migrations for `files`, `candidate_profiles`, `candidate_educations`, `candidate_experiences`, `skills`, `candidate_skills`, `candidate_cvs`, `consent_records`. Seed base skills taxonomy.
* **Backend Tasks:** Implement `core/storage.py` (Backblaze B2 S3 client), `documents` module (`/cvs/upload-url`, `/cvs/{id}/confirm` with `%PDF-` magic-byte check, `/cvs/{id}/download-url`), `candidates` module, and ARQ daily orphaned-file cleanup cron.
* **Frontend Tasks:** Build Candidate Dashboard (`/dashboard/profile`, `/dashboard/cvs`, `/dashboard/privacy`) with direct-to-B2 upload progress bar and React Hook Form + Zod validation.
* **Infrastructure Tasks:** Provision `portal-private` and `portal-public` Backblaze B2 buckets with CORS rules and 24h incomplete-multipart lifecycle policy.
* **Testing Tasks:** Mocked B2 integration tests for valid/spoofed PDF uploads, cross-user CV isolation, and consent versioning.
* **Definition of Done:** Candidates can complete their profile, upload multiple PDF CVs directly to B2, download them via short-lived presigned URLs, and toggle recruitment outreach consent.

### Milestone 3: Admin-Managed Companies & Job Portal

* **Objective:** Launch the core SEO-friendly job board and internal admin job management workflow.
* **Dependencies:** Milestone 2 (for company logo uploads).
* **Features:** Company profiles, job CRUD, lifecycle state machine (`DRAFT` → `SCHEDULED` → `PUBLISHED` → `EXPIRED` → `ARCHIVED`), PostgreSQL FTS + trigram search, filters, featured jobs, bookmarks, view tracking.
* **Database Tasks:** Migrations for `companies`, `job_categories`, `jobs` (with `TSVECTOR` + GIN indexes), `job_skills`, `saved_jobs`, `job_daily_stats`. Seed job categories.
* **Backend Tasks:** Implement `companies` and `jobs` modules, `nh3` HTML sanitization, PostgreSQL FTS query builder, and ARQ 5-minute cron for scheduled publishing and auto-expiration.
* **Frontend Tasks:** Build public SSR/ISR pages (`/jobs`, `/jobs/[slug]` with `JobPosting` JSON-LD, `/companies/[slug]`, dynamic `sitemap.ts`); Candidate bookmarks (`/dashboard/saved-jobs`); Admin Companies & Jobs CRUD with Tiptap editor (`/admin/companies`, `/admin/jobs`).
* **Testing Tasks:** FTS search/filter accuracy tests, job lifecycle transition tests, ARQ expiration cron test, and SSR SEO metadata verification.
* **Definition of Done:** Admins can publish jobs with company logos; visitors can search, filter, and view SEO-indexed job pages; expired jobs transition automatically.

### Milestone 4: Job Applications & Admin Applicant Tracking

* **Objective:** Complete the end-to-end hiring pipeline for candidates and internal admin staff.
* **Dependencies:** Milestones 2 & 3.
* **Features:** Apply with selected CV snapshot, duplicate prevention, candidate application tracking & withdrawal, admin applicant pipeline, status transitions with history, audited admin CV downloads, consent-filtered talent pool.
* **Database Tasks:** Migrations for `job_applications` (`UNIQUE (job_id, candidate_id)`) and `application_status_history`.
* **Backend Tasks:** Implement `applications` module, status transition matrix, atomic history + audit writes, email notifications on apply/status change, and admin candidate search filtered by active `RECRUITMENT_OUTREACH` consent.
* **Frontend Tasks:** Build Job Apply modal/flow, Candidate Applications timeline (`/dashboard/applications`), Admin Applicant Pipeline table with status update drawer & audited CV viewer (`/admin/applications`, `/admin/candidates`).
* **Testing Tasks:** Duplicate application `409` test, unverified-email `403` test, ADR-03 soft-deleted CV access for historical applications, mandatory `audit_logs` check on admin CV download, and consent-filtered talent pool test.
* **Definition of Done:** Candidates can apply using any verified CV and track status updates; admins can shortlist/interview/hire/reject applicants and download CVs with full audit trails.

### Milestone 5: Courses, Curriculum & Free Enrollments

* **Objective:** Launch the admin-managed course catalog, curriculum builder, free enrollments, and student learning experience.
* **Dependencies:** Milestone 2 (for thumbnails & private course PDFs).
* **Features:** Course CRUD, modules, rich-text lessons, downloadable private PDF resources, preview lessons, free enrollment, lesson completion progress tracking.
* **Database Tasks:** Migrations for `courses`, `course_modules`, `course_lessons`, `course_resources`, `enrollments`, `lesson_progress`.
* **Backend Tasks:** Implement `courses` and `enrollments` modules, enrollment-gated presigned download URLs for course PDFs, and progress calculation.
* **Frontend Tasks:** Build public Course Catalog (`/courses`, `/courses/[slug]`), Student Learning Player (`/dashboard/courses`, `/dashboard/courses/[slug]/learn`), and Admin Course & Curriculum Builder (`/admin/courses`).
* **Testing Tasks:** Access-control tests verifying non-enrolled users receive `403` on non-preview lessons and private course resources; progress percentage calculation tests.
* **Definition of Done:** Admins can publish courses with modules, lessons, and PDFs; students can enroll in free courses, access materials, and track completion progress.

### Milestone 6: Paid Commerce, Payment Gateways & Webhooks

* **Objective:** Enable secure, idempotent paid course purchases via eSewa, Khalti, and admin-verified manual bank transfers.
* **Dependencies:** Milestone 5.
* **Features:** Order creation, decoupled `PaymentGateway` adapters (eSewa, Khalti, Manual Bank), server-to-server verification, idempotent webhooks, automatic enrollment unlock, admin order & refund management.
* **Database Tasks:** Migrations for `orders` and `payment_transactions` (with `idempotency_key UNIQUE`).
* **Backend Tasks:** Implement `commerce` module, `PaymentGateway` protocol + eSewa/Khalti adapters, `SELECT ... FOR UPDATE` webhook idempotency, email receipts, and refund-triggered enrollment revocation.
* **Frontend Tasks:** Build Checkout flow (`/courses/[slug]/checkout`, `/payments/callback`), Student Purchase History (`/dashboard/orders`), and Admin Orders/Refunds console (`/admin/orders`).
* **Testing Tasks:** `respx`-mocked gateway verification tests, tampered signature/amount rejection tests, concurrent duplicate webhook idempotency test, and refund revocation test.
* **Definition of Done:** Paid courses unlock only after server-side gateway verification; duplicate webhooks are safely ignored; admins can verify manual transfers and issue refunds.

### Milestone 7: Hardening, E2E Testing, Load Testing & Production Launch

* **Objective:** Validate security, performance, and operational readiness before opening to public traffic.
* **Dependencies:** Milestones 0–6.
* **Backend & Frontend Tasks:** Finalize security headers (`CSP`, `HSTS`), OpenAPI-to-TypeScript contract sync, Sentry integration, and admin dashboard analytics summary.
* **Infrastructure Tasks:** Provision Production VPS (Docker Compose + Caddy), Managed PostgreSQL 16 (PITR enabled), Cloudflare DNS/WAF/CDN, nightly encrypted `pg_dump` to B2, and uptime alerts.
* **Testing Tasks:** Execute all 5 Playwright E2E journeys against Staging; run `k6` load tests (50–100 VUs); perform a full PostgreSQL backup-and-restore drill.
* **Definition of Done:** All automated CI/E2E gates pass; `k6` meets p95 < 250ms target; backup restore drill succeeds; production environment is live with HTTPS, monitoring, and alerting active.

---

### Post-MVP Roadmap (Milestones 8–12)

Milestones 0–7 are complete on `pre-dev`. Production Go-Live (Milestone 8) and Post-MVP / Phase 2 feature phases (Milestones 9–12) are tracked in [next_phases_roadmap.md](file:///home/sam069/techsphere/job_portal/docs/next_phases_roadmap.md).