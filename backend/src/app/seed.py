import asyncio
from datetime import UTC, datetime
from decimal import Decimal
from typing import TypedDict
from uuid import UUID

import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.database import create_db_engine_and_sessionmaker, uuid7
from app.core.security import hash_password
from app.modules.applications.models import ApplicationStatusHistory, JobApplication
from app.modules.audit.service import record_audit_event
from app.modules.candidates.models import CandidateProfile, Skill
from app.modules.commerce.models import Order, PaymentTransaction
from app.modules.companies.models import Company
from app.modules.courses.models import Course, CourseLesson, CourseModule
from app.modules.documents.models import CandidateCV, FileRecord
from app.modules.enrollments.models import Enrollment
from app.modules.jobs.models import Job, JobCategory, JobSkill
from app.modules.users.models import User
from app.modules.users.permissions import UserRole

logger = structlog.get_logger(__name__)

BASE_SKILLS: tuple[tuple[str, str], ...] = (
    ("Python", "python"),
    ("TypeScript", "typescript"),
    ("JavaScript", "javascript"),
    ("React", "react"),
    ("Next.js", "nextjs"),
    ("FastAPI", "fastapi"),
    ("Django", "django"),
    ("Node.js", "nodejs"),
    ("PostgreSQL", "postgresql"),
    ("Redis", "redis"),
    ("Docker", "docker"),
    ("Kubernetes", "kubernetes"),
    ("AWS", "aws"),
    ("Linux", "linux"),
    ("Git", "git"),
    ("CI/CD", "ci-cd"),
    ("GraphQL", "graphql"),
    ("REST APIs", "rest-apis"),
    ("SQL", "sql"),
    ("Tailwind CSS", "tailwind-css"),
    ("HTML & CSS", "html-css"),
    ("Java", "java"),
    ("Go", "go"),
    ("C#", "csharp"),
    ("Machine Learning", "machine-learning"),
    ("Data Analysis", "data-analysis"),
    ("UI/UX Design", "ui-ux-design"),
    ("Figma", "figma"),
    ("Product Management", "product-management"),
    ("Project Management", "project-management"),
    ("Agile / Scrum", "agile-scrum"),
    ("QA & Testing", "qa-testing"),
    ("Playwright", "playwright"),
    ("Cybersecurity", "cybersecurity"),
    ("DevOps", "devops"),
)

BASE_JOB_CATEGORIES: tuple[tuple[str, str], ...] = (
    ("Software Engineering", "software-engineering"),
    ("Data & AI", "data-ai"),
    ("Product & Design", "product-design"),
    ("DevOps & Cloud", "devops-cloud"),
    ("QA & Testing", "qa-testing"),
    ("Cybersecurity", "cybersecurity"),
    ("Marketing & Growth", "marketing-growth"),
    ("Operations & Management", "operations-management"),
)


class _SampleCompanySpec(TypedDict):
    name: str
    slug: str
    industry: str
    location: str
    website_url: str
    description: str


class _SampleJobSpec(TypedDict):
    title: str
    slug: str
    company_slug: str
    category_slug: str
    location: str
    work_mode: str
    job_type: str
    experience_level: str
    salary_min: int | None
    salary_max: int | None
    is_salary_visible: bool
    is_featured: bool
    description_html: str
    requirements_html: str
    responsibilities_html: str
    skill_slugs: tuple[str, ...]


SAMPLE_COMPANIES: tuple[_SampleCompanySpec, ...] = (
    {
        "name": "TechSphere Labs",
        "slug": "techsphere-labs",
        "industry": "Software & Cloud Engineering",
        "location": "Kathmandu, Nepal",
        "website_url": "https://techsphere.dev",
        "description": (
            "TechSphere Labs builds developer platforms, cloud-native APIs, and applied AI tools "
            "for high-growth engineering teams across South Asia and beyond."
        ),
    },
    {
        "name": "Himalaya Cloud Systems",
        "slug": "himalaya-cloud-systems",
        "industry": "Infrastructure & DevOps",
        "location": "Lalitpur, Nepal",
        "website_url": "https://himalayacloud.example.com",
        "description": (
            "Managed Kubernetes, observability, and zero-trust infrastructure engineering "
            "for fintech and enterprise workloads."
        ),
    },
    {
        "name": "PeakData Analytics",
        "slug": "peakdata-analytics",
        "industry": "Data & Machine Learning",
        "location": "Remote (Nepal)",
        "website_url": "https://peakdata.example.com",
        "description": (
            "Turning messy operational data into real-time forecasting and decision intelligence."
        ),
    },
)

SAMPLE_JOBS: tuple[_SampleJobSpec, ...] = (
    {
        "title": "Senior Python & FastAPI Engineer",
        "slug": "senior-python-fastapi-engineer",
        "company_slug": "techsphere-labs",
        "category_slug": "software-engineering",
        "location": "Kathmandu, Nepal",
        "work_mode": "HYBRID",
        "job_type": "FULL_TIME",
        "experience_level": "SENIOR",
        "salary_min": 160000,
        "salary_max": 240000,
        "is_salary_visible": True,
        "is_featured": True,
        "description_html": (
            "<p>Join our core platform team to architect high-throughput FastAPI microservices "
            "backed by PostgreSQL 16 and Redis.</p>"
        ),
        "responsibilities_html": (
            "<ul><li>Design modular APIs with async SQLAlchemy 2.x</li>"
            "<li>Lead code reviews and mentor mid-level engineers</li>"
            "<li>Optimize PostgreSQL queries and background ARQ workers</li></ul>"
        ),
        "requirements_html": (
            "<ul><li>4+ years of production Python experience</li>"
            "<li>Strong command of PostgreSQL, Docker, and REST APIs</li></ul>"
        ),
        "skill_slugs": ("python", "fastapi", "postgresql", "redis", "docker"),
    },
    {
        "title": "Full-Stack TypeScript Engineer (Next.js)",
        "slug": "fullstack-typescript-engineer-nextjs",
        "company_slug": "techsphere-labs",
        "category_slug": "software-engineering",
        "location": "Kathmandu, Nepal",
        "work_mode": "HYBRID",
        "job_type": "FULL_TIME",
        "experience_level": "MID",
        "salary_min": 110000,
        "salary_max": 165000,
        "is_salary_visible": True,
        "is_featured": True,
        "description_html": (
            "<p>Build fast, accessible user interfaces with Next.js App Router, TypeScript, "
            "and Tailwind CSS.</p>"
        ),
        "responsibilities_html": (
            "<ul><li>Deliver SSR/ISR pages and interactive dashboards</li>"
            "<li>Collaborate closely with product design and backend engineers</li></ul>"
        ),
        "requirements_html": (
            "<ul><li>2+ years with React, Next.js, and TypeScript</li>"
            "<li>Familiarity with TanStack Query and Zod</li></ul>"
        ),
        "skill_slugs": ("typescript", "react", "nextjs", "tailwind-css"),
    },
    {
        "title": "DevOps & Kubernetes Platform Engineer",
        "slug": "devops-kubernetes-platform-engineer",
        "company_slug": "himalaya-cloud-systems",
        "category_slug": "devops-cloud",
        "location": "Lalitpur, Nepal",
        "work_mode": "ONSITE",
        "job_type": "FULL_TIME",
        "experience_level": "SENIOR",
        "salary_min": 150000,
        "salary_max": 220000,
        "is_salary_visible": True,
        "is_featured": False,
        "description_html": (
            "<p>Own CI/CD pipelines, container orchestration, and observability across "
            "multi-region cloud clusters.</p>"
        ),
        "responsibilities_html": (
            "<ul><li>Maintain Kubernetes clusters and automated GitHub Actions pipelines</li>"
            "<li>Improve incident response, backups, and security posture</li></ul>"
        ),
        "requirements_html": (
            "<ul><li>Strong Linux, Docker, Kubernetes, and AWS experience</li></ul>"
        ),
        "skill_slugs": ("docker", "kubernetes", "aws", "linux", "ci-cd", "devops"),
    },
    {
        "title": "Machine Learning & Data Engineer",
        "slug": "machine-learning-data-engineer",
        "company_slug": "peakdata-analytics",
        "category_slug": "data-ai",
        "location": "Remote",
        "work_mode": "REMOTE",
        "job_type": "FULL_TIME",
        "experience_level": "MID",
        "salary_min": 120000,
        "salary_max": 180000,
        "is_salary_visible": True,
        "is_featured": False,
        "description_html": (
            "<p>Build reliable data pipelines and deploy practical ML models for "
            "enterprise forecasting.</p>"
        ),
        "responsibilities_html": (
            "<ul><li>Develop ETL workflows in Python and SQL</li>"
            "<li>Evaluate and monitor model accuracy in production</li></ul>"
        ),
        "requirements_html": (
            "<ul><li>Experience with Python, SQL, and Machine Learning fundamentals</li></ul>"
        ),
        "skill_slugs": ("python", "sql", "postgresql", "machine-learning", "data-analysis"),
    },
    {
        "title": "QA Automation Engineer (Playwright)",
        "slug": "qa-automation-engineer-playwright",
        "company_slug": "techsphere-labs",
        "category_slug": "qa-testing",
        "location": "Kathmandu, Nepal",
        "work_mode": "REMOTE",
        "job_type": "CONTRACT",
        "experience_level": "MID",
        "salary_min": 80000,
        "salary_max": 120000,
        "is_salary_visible": False,
        "is_featured": False,
        "description_html": (
            "<p>Design and maintain end-to-end Playwright test suites "
            "and API regression checks.</p>"
        ),
        "responsibilities_html": (
            "<ul><li>Automate critical user journeys in Playwright</li>"
            "<li>Integrate test gates into CI/CD</li></ul>"
        ),
        "requirements_html": (
            "<ul><li>Hands-on experience with Playwright and TypeScript</li></ul>"
        ),
        "skill_slugs": ("playwright", "qa-testing", "typescript", "ci-cd"),
    },
)


async def seed_super_admin(db: AsyncSession, settings: Settings) -> tuple[User, bool]:
    """Idempotently create the initial SUPER_ADMIN user if not already present."""
    stmt = select(User).where(
        User.email == settings.SEED_SUPER_ADMIN_EMAIL.strip(),
        User.deleted_at.is_(None),
    )
    existing = (await db.execute(stmt)).scalar_one_or_none()
    if existing is not None:
        return existing, False

    user = User(
        email=settings.SEED_SUPER_ADMIN_EMAIL.strip(),
        password_hash=hash_password(settings.SEED_SUPER_ADMIN_PASSWORD),
        full_name=settings.SEED_SUPER_ADMIN_NAME.strip(),
        role=UserRole.SUPER_ADMIN.value,
        is_active=True,
        email_verified_at=datetime.now(UTC),
    )
    db.add(user)
    await db.flush()

    await record_audit_event(
        db,
        actor_id=None,
        action="system.super_admin_seeded",
        resource_type="user",
        resource_id=str(user.id),
        metadata={"email": user.email},
    )
    await db.commit()
    await db.refresh(user)
    return user, True


async def seed_skills(db: AsyncSession) -> int:
    """Idempotently seed canonical skills taxonomy, returning count of newly added rows."""
    existing_slugs = set((await db.execute(select(Skill.slug))).scalars().all())
    added = 0
    for name, slug in BASE_SKILLS:
        if slug in existing_slugs:
            continue
        db.add(Skill(name=name, slug=slug))
        added += 1
    if added > 0:
        await db.commit()
    return added


async def seed_job_categories(db: AsyncSession) -> int:
    """Idempotently seed base job categories, returning count of newly added rows."""
    existing_slugs = set((await db.execute(select(JobCategory.slug))).scalars().all())
    added = 0
    for name, slug in BASE_JOB_CATEGORIES:
        if slug in existing_slugs:
            continue
        db.add(JobCategory(name=name, slug=slug))
        added += 1
    if added > 0:
        await db.commit()
    return added


async def seed_sample_companies_and_jobs(
    db: AsyncSession,
    *,
    actor_id: UUID,
) -> tuple[int, int]:
    """Idempotently seed sample companies and published jobs for local/demo exploration."""
    now = datetime.now(UTC)
    existing_companies = {c.slug: c for c in (await db.execute(select(Company))).scalars().all()}
    companies_added = 0
    for spec in SAMPLE_COMPANIES:
        if spec["slug"] in existing_companies:
            continue
        company = Company(
            name=spec["name"],
            slug=spec["slug"],
            industry=spec["industry"],
            location=spec["location"],
            website_url=spec["website_url"],
            description=spec["description"],
        )
        db.add(company)
        existing_companies[spec["slug"]] = company
        companies_added += 1

    if companies_added > 0:
        await db.flush()

    categories_by_slug = {
        cat.slug: cat for cat in (await db.execute(select(JobCategory))).scalars().all()
    }
    skills_by_slug = {sk.slug: sk for sk in (await db.execute(select(Skill))).scalars().all()}
    existing_job_slugs = set((await db.execute(select(Job.slug))).scalars().all())

    jobs_added = 0
    for jspec in SAMPLE_JOBS:
        if jspec["slug"] in existing_job_slugs:
            continue
        company = existing_companies[jspec["company_slug"]]
        category = categories_by_slug.get(jspec["category_slug"])
        job = Job(
            slug=jspec["slug"],
            title=jspec["title"],
            company_id=company.id,
            category_id=category.id if category else None,
            created_by=actor_id,
            description_html=jspec["description_html"],
            requirements_html=jspec["requirements_html"],
            responsibilities_html=jspec["responsibilities_html"],
            location=jspec["location"],
            work_mode=jspec["work_mode"],
            job_type=jspec["job_type"],
            experience_level=jspec["experience_level"],
            salary_min=Decimal(jspec["salary_min"]) if jspec["salary_min"] is not None else None,
            salary_max=Decimal(jspec["salary_max"]) if jspec["salary_max"] is not None else None,
            salary_currency="NPR",
            is_salary_visible=jspec["is_salary_visible"],
            status="PUBLISHED",
            is_featured=jspec["is_featured"],
            published_at=now,
        )
        db.add(job)
        await db.flush()
        for sk_slug in jspec["skill_slugs"]:
            sk = skills_by_slug.get(sk_slug)
            if sk is not None:
                db.add(JobSkill(job_id=job.id, skill_id=sk.id))
        jobs_added += 1

    if companies_added > 0 or jobs_added > 0:
        await db.commit()

    return companies_added, jobs_added


class _SampleLessonSpec(TypedDict):
    title: str
    content_html: str
    duration_minutes: int
    is_preview: bool


class _SampleModuleSpec(TypedDict):
    title: str
    description: str
    lessons: tuple[_SampleLessonSpec, ...]


class _SampleCourseSpec(TypedDict):
    slug: str
    title: str
    subtitle: str
    category: str
    level: str
    instructor_name: str
    instructor_bio: str
    description_html: str
    is_free: bool
    price_npr: str
    modules: tuple[_SampleModuleSpec, ...]


SAMPLE_COURSES: tuple[_SampleCourseSpec, ...] = (
    {
        "slug": "fastapi-postgresql-production",
        "title": "Production FastAPI & Async PostgreSQL",
        "subtitle": "Design modular monoliths with SQLAlchemy 2.x, Alembic, and Redis.",
        "category": "Backend",
        "level": "INTERMEDIATE",
        "instructor_name": "Sita Gurung",
        "instructor_bio": (
            "Staff Backend Engineer with 9+ years building high-throughput Python APIs "
            "and distributed data systems."
        ),
        "description_html": (
            "<p>Learn how to structure a production-ready FastAPI application using "
            "async SQLAlchemy 2.x, deterministic migrations, structured logging, and RBAC.</p>"
            "<ul><li>Clean module boundaries</li>"
            "<li>Async session management &amp; connection pooling</li>"
            "<li>Background jobs with Redis &amp; ARQ</li></ul>"
        ),
        "is_free": True,
        "price_npr": "0.00",
        "modules": (
            {
                "title": "Architecture & Async Foundations",
                "description": (
                    "Set up a modular FastAPI factory with typed settings and async SQLAlchemy."
                ),
                "lessons": (
                    {
                        "title": "Modular Monolith Project Layout",
                        "content_html": (
                            "<h2>Why Modular Monoliths?</h2>"
                            "<p>Grouping models, schemas, services, and routers by domain "
                            "keeps coupling low while preserving ACID transactions.</p>"
                        ),
                        "duration_minutes": 12,
                        "is_preview": True,
                    },
                    {
                        "title": "AsyncSession Lifecycles & Savepoints",
                        "content_html": (
                            "<h2>Managing Async Sessions</h2>"
                            "<p>Always scope one <code>AsyncSession</code> per request and "
                            "avoid sharing session objects across concurrent tasks.</p>"
                        ),
                        "duration_minutes": 18,
                        "is_preview": False,
                    },
                ),
            },
            {
                "title": "Security, RBAC & Testing",
                "description": (
                    "Implement Argon2id auth, granular permissions, and real PostgreSQL tests."
                ),
                "lessons": (
                    {
                        "title": "Dependency-Injected Permission Guards",
                        "content_html": (
                            "<h2>Granular Staff Permissions</h2>"
                            "<p>Compose FastAPI dependencies like "
                            "<code>require_permission(...)</code> so every endpoint declares "
                            "its exact authorization boundary.</p>"
                        ),
                        "duration_minutes": 15,
                        "is_preview": False,
                    },
                ),
            },
        ),
    },
    {
        "slug": "nextjs-app-router-typescript",
        "title": "Next.js App Router & TypeScript Patterns",
        "subtitle": "Build fast, SEO-indexed web apps with Server Components and TanStack Query.",
        "category": "Frontend",
        "level": "BEGINNER",
        "instructor_name": "Aarav Shrestha",
        "instructor_bio": (
            "Principal Frontend Architect focused on React performance, "
            "accessibility, and design systems."
        ),
        "description_html": (
            "<p>Master the Next.js App Router mental model: when to use Server Components "
            "for SEO and SSR, and when to pair Client Components with TanStack Query.</p>"
        ),
        "is_free": True,
        "price_npr": "0.00",
        "modules": (
            {
                "title": "Server vs. Client Components",
                "description": "Understand rendering boundaries, metadata, and structured JSON-LD.",
                "lessons": (
                    {
                        "title": "SEO Metadata & JSON-LD in App Router",
                        "content_html": (
                            "<h2>Server-First SEO</h2>"
                            "<p>Use <code>generateMetadata</code> and "
                            "<code>application/ld+json</code> scripts on dynamic routes so "
                            "search engines index rich snippets.</p>"
                        ),
                        "duration_minutes": 10,
                        "is_preview": True,
                    },
                    {
                        "title": "Optimistic UI with TanStack Query",
                        "content_html": (
                            "<h2>Query Keys &amp; Invalidation</h2>"
                            "<p>Keep client state synchronized with backend mutations "
                            "using targeted query invalidation.</p>"
                        ),
                        "duration_minutes": 16,
                        "is_preview": False,
                    },
                ),
            },
        ),
    },
    {
        "slug": "postgresql-indexing-performance",
        "title": "PostgreSQL Indexing & Query Tuning",
        "subtitle": "Master B-Tree, GIN, trigram search, and EXPLAIN ANALYZE.",
        "category": "Data",
        "level": "ADVANCED",
        "instructor_name": "Bikash Adhikari",
        "instructor_bio": (
            "Database Reliability Engineer specializing in PostgreSQL internals "
            "and query optimization."
        ),
        "description_html": (
            "<p>Go beyond basic indexes. Learn how PostgreSQL executes queries, "
            "when partial indexes shine, and how to power fast full-text search.</p>"
        ),
        "is_free": True,
        "price_npr": "0.00",
        "modules": (
            {
                "title": "Index Internals",
                "description": "B-Tree selectivity, partial indexes, and GIN trigram operators.",
                "lessons": (
                    {
                        "title": "Reading EXPLAIN (ANALYZE, BUFFERS)",
                        "content_html": (
                            "<h2>Spotting Sequential Scans</h2>"
                            "<p>Compare estimated vs. actual rows and watch buffer hits vs. "
                            "reads to validate index usage.</p>"
                        ),
                        "duration_minutes": 14,
                        "is_preview": True,
                    },
                    {
                        "title": "Full-Text Search with TSVECTOR & GIN",
                        "content_html": (
                            "<h2>Weighted Search Vectors</h2>"
                            "<p>Combine <code>setweight</code> with <code>ts_rank</code> "
                            "for instant, zero-dependency search.</p>"
                        ),
                        "duration_minutes": 20,
                        "is_preview": False,
                    },
                ),
            },
        ),
    },
    {
        "slug": "docker-kubernetes-devops-bootcamp",
        "title": "Docker & Production Deployment Essentials",
        "subtitle": "Containerize full-stack apps with multi-stage builds, Caddy, and CI/CD.",
        "category": "DevOps",
        "level": "INTERMEDIATE",
        "instructor_name": "Prakash Tamang",
        "instructor_bio": (
            "DevOps Lead managing cloud-native deployments and automated CI pipelines."
        ),
        "description_html": (
            "<p>Ship reliable containers from local Docker Compose to production VPS "
            "deployments with automated TLS and zero-downtime migrations.</p>"
        ),
        "is_free": False,
        "price_npr": "2499.00",
        "modules": (
            {
                "title": "Multi-Stage Dockerfiles",
                "description": "Minimize image size and run non-root containers safely.",
                "lessons": (
                    {
                        "title": "Layer Caching & Security Hardening",
                        "content_html": (
                            "<h2>Lean Production Images</h2>"
                            "<p>Copy lockfiles first to maximize build cache hits and drop "
                            "build-time toolchains in the final stage.</p>"
                        ),
                        "duration_minutes": 15,
                        "is_preview": True,
                    },
                ),
            },
        ),
    },
)


async def seed_sample_courses(
    db: AsyncSession,
    *,
    actor_id: UUID,
) -> int:
    """Idempotently seed sample published courses, modules, and lessons."""
    existing_slugs = set((await db.execute(select(Course.slug))).scalars().all())
    added = 0
    now = datetime.now(UTC)

    for cspec in SAMPLE_COURSES:
        if cspec["slug"] in existing_slugs:
            continue
        course = Course(
            id=uuid7(),
            slug=cspec["slug"],
            title=cspec["title"],
            subtitle=cspec["subtitle"],
            category=cspec["category"],
            level=cspec["level"],
            instructor_name=cspec["instructor_name"],
            instructor_bio=cspec["instructor_bio"],
            description_html=cspec["description_html"],
            is_free=cspec["is_free"],
            price_npr=Decimal(cspec["price_npr"]),
            currency="NPR",
            is_published=True,
            published_at=now,
            created_by=actor_id,
        )
        db.add(course)
        await db.flush()

        for mod_idx, mspec in enumerate(cspec["modules"]):
            mod = CourseModule(
                id=uuid7(),
                course_id=course.id,
                title=mspec["title"],
                description=mspec["description"],
                sort_order=mod_idx,
            )
            db.add(mod)
            await db.flush()

            for les_idx, lspec in enumerate(mspec["lessons"]):
                db.add(
                    CourseLesson(
                        id=uuid7(),
                        module_id=mod.id,
                        title=lspec["title"],
                        content_type="TEXT",
                        content_html=lspec["content_html"],
                        duration_minutes=lspec["duration_minutes"],
                        is_preview=lspec["is_preview"],
                        sort_order=les_idx,
                    )
                )
        added += 1

    if added > 0:
        await db.commit()
    return added


SAMPLE_APPLICANTS: tuple[dict[str, str], ...] = (
    {
        "email": "sita.karki@example.com",
        "full_name": "Sita Karki",
        "headline": "Senior Backend Engineer (Python / FastAPI)",
        "location": "Kathmandu, Nepal",
        "status": "SHORTLISTED",
        "cover_letter": (
            "I have 5 years of production Python & FastAPI experience building "
            "high-throughput APIs backed by PostgreSQL and Redis."
        ),
        "note": "Strong PostgreSQL indexing & async Python background.",
    },
    {
        "email": "rohan.gurung@example.com",
        "full_name": "Rohan Gurung",
        "headline": "Full-Stack TypeScript & Next.js Developer",
        "location": "Lalitpur, Nepal",
        "status": "INTERVIEW",
        "cover_letter": (
            "Passionate about accessible React/Next.js applications and clean API design."
        ),
        "note": "Technical interview scheduled for Thursday.",
    },
    {
        "email": "anisha.thapa@example.com",
        "full_name": "Anisha Thapa",
        "headline": "Cloud & DevOps Engineer",
        "location": "Pokhara, Nepal",
        "status": "UNDER_REVIEW",
        "cover_letter": (
            "Experienced with Docker, Linux hardening, CI/CD pipelines, and managed PostgreSQL."
        ),
        "note": "Reviewing infrastructure case study.",
    },
    {
        "email": "bibek.adhikari@example.com",
        "full_name": "Bibek Adhikari",
        "headline": "Junior Software Engineer",
        "location": "Bhaktapur, Nepal",
        "status": "SUBMITTED",
        "cover_letter": (
            "Recent CS graduate eager to contribute to backend and frontend features."
        ),
        "note": "",
    },
    {
        "email": "prativa.sharma@example.com",
        "full_name": "Prativa Sharma",
        "headline": "Product-Minded Frontend Engineer",
        "location": "Kathmandu, Nepal",
        "status": "OFFERED",
        "cover_letter": (
            "Led design system migrations and SSR performance optimizations in Next.js."
        ),
        "note": "Offer letter sent.",
    },
)


async def seed_sample_applicants(
    db: AsyncSession,
    *,
    actor_id: UUID,
) -> tuple[int, int]:
    """Idempotently seed sample candidates, verified CVs, and job applications."""
    jobs = (
        await db.execute(
            select(Job)
            .where(Job.status == "PUBLISHED", Job.deleted_at.is_(None))
            .order_by(Job.created_at.asc())
        )
    ).scalars().all()
    if not jobs:
        return 0, 0

    now = datetime.now(UTC)
    candidates_added = 0
    applications_added = 0

    for idx, spec in enumerate(SAMPLE_APPLICANTS):
        user = (
            await db.execute(select(User).where(User.email == spec["email"]))
        ).scalar_one_or_none()

        if user is None:
            user = User(
                id=uuid7(),
                email=spec["email"],
                password_hash=hash_password("Candidate123!"),
                full_name=spec["full_name"],
                role=UserRole.USER.value,
                is_active=True,
                email_verified_at=now,
            )
            db.add(user)
            await db.flush()
            candidates_added += 1

        profile = (
            await db.execute(
                select(CandidateProfile).where(CandidateProfile.user_id == user.id)
            )
        ).scalar_one_or_none()
        if profile is None:
            db.add(
                CandidateProfile(
                    user_id=user.id,
                    headline=spec["headline"],
                    location=spec["location"],
                    years_of_experience=2 + idx,
                    profile_completeness=85,
                )
            )

        cv = (
            await db.execute(
                select(CandidateCV).where(
                    CandidateCV.candidate_id == user.id,
                    CandidateCV.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if cv is None:
            file_id = uuid7()
            file_rec = FileRecord(
                id=file_id,
                uploaded_by=user.id,
                bucket_type="PRIVATE",
                storage_key=f"cvs/{user.id}/{file_id}.pdf",
                original_filename=f"{spec['full_name'].lower().replace(' ', '_')}_cv.pdf",
                content_type="application/pdf",
                size_bytes=102400,
                upload_status="VERIFIED",
                verified_at=now,
            )
            db.add(file_rec)
            await db.flush()

            cv = CandidateCV(
                id=uuid7(),
                candidate_id=user.id,
                file_id=file_rec.id,
                title=f"{spec['full_name']} Resume",
                version_number=1,
                is_default=True,
            )
            db.add(cv)
            await db.flush()

        target_job = jobs[idx % len(jobs)]
        existing_app = (
            await db.execute(
                select(JobApplication).where(
                    JobApplication.job_id == target_job.id,
                    JobApplication.candidate_id == user.id,
                )
            )
        ).scalar_one_or_none()
        if existing_app is None:
            app_row = JobApplication(
                id=uuid7(),
                job_id=target_job.id,
                candidate_id=user.id,
                cv_id=cv.id,
                cover_letter=spec["cover_letter"],
                status=spec["status"],
                internal_notes=spec["note"] or None,
            )
            db.add(app_row)
            await db.flush()

            db.add(
                ApplicationStatusHistory(
                    id=uuid7(),
                    application_id=app_row.id,
                    from_status=None,
                    to_status="SUBMITTED",
                    changed_by=user.id,
                    note="Application submitted",
                )
            )
            if spec["status"] != "SUBMITTED":
                db.add(
                    ApplicationStatusHistory(
                        id=uuid7(),
                        application_id=app_row.id,
                        from_status="SUBMITTED",
                        to_status=spec["status"],
                        changed_by=actor_id,
                        note=spec["note"] or None,
                    )
                )
            target_job.applications_count = (target_job.applications_count or 0) + 1
            applications_added += 1

    if candidates_added > 0 or applications_added > 0:
        await db.commit()
    return candidates_added, applications_added


SAMPLE_ORDERS: tuple[dict[str, str], ...] = (
    {
        "order_number": "ORD-SEED-0001",
        "email": "sita.karki@example.com",
        "provider": "ESEWA",
        "status": "PAID",
        "provider_ref": "ESEWA-SEED-9001",
        "manual_reference": "",
        "manual_note": "",
        "refund_reason": "",
    },
    {
        "order_number": "ORD-SEED-0002",
        "email": "rohan.gurung@example.com",
        "provider": "KHALTI",
        "status": "PAID",
        "provider_ref": "KHALTI-SEED-9002",
        "manual_reference": "",
        "manual_note": "",
        "refund_reason": "",
    },
    {
        "order_number": "ORD-SEED-0003",
        "email": "anisha.thapa@example.com",
        "provider": "MANUAL_BANK",
        "status": "PENDING",
        "provider_ref": "ORD-SEED-0003",
        "manual_reference": "NABIL-20261201-8841",
        "manual_note": "Transferred via mobile banking — awaiting admin verification.",
        "refund_reason": "",
    },
    {
        "order_number": "ORD-SEED-0004",
        "email": "prativa.sharma@example.com",
        "provider": "ESEWA",
        "status": "REFUNDED",
        "provider_ref": "ESEWA-SEED-9004",
        "manual_reference": "",
        "manual_note": "",
        "refund_reason": "Purchased wrong cohort by mistake.",
    },
)


async def seed_sample_orders(
    db: AsyncSession,
    *,
    actor_id: UUID,
) -> int:
    """Idempotently seed sample paid, pending manual, and refunded course orders."""
    paid_course = (
        await db.execute(
            select(Course)
            .where(
                Course.is_free.is_(False),
                Course.is_published.is_(True),
                Course.deleted_at.is_(None),
            )
            .order_by(Course.created_at.asc())
        )
    ).scalars().first()
    if paid_course is None:
        return 0

    existing_numbers = set((await db.execute(select(Order.order_number))).scalars().all())
    now = datetime.now(UTC)
    orders_added = 0

    for spec in SAMPLE_ORDERS:
        if spec["order_number"] in existing_numbers:
            continue
        user = (
            await db.execute(select(User).where(User.email == spec["email"]))
        ).scalar_one_or_none()
        if user is None:
            continue

        order_id = uuid7()
        status = spec["status"]
        order = Order(
            id=order_id,
            order_number=spec["order_number"],
            user_id=user.id,
            course_id=paid_course.id,
            amount_npr=paid_course.price_npr,
            currency=paid_course.currency,
            provider=spec["provider"],
            status=status,
            manual_reference=spec["manual_reference"] or None,
            manual_note=spec["manual_note"] or None,
            paid_at=now if status in ("PAID", "REFUNDED") else None,
            refunded_at=now if status == "REFUNDED" else None,
            refunded_by=actor_id if status == "REFUNDED" else None,
            refund_reason=spec["refund_reason"] or None,
        )
        db.add(order)
        await db.flush()

        tx_status = (
            "SUCCEEDED"
            if status == "PAID"
            else "REFUNDED"
            if status == "REFUNDED"
            else "PENDING"
        )
        event_type = (
            "REFUND"
            if status == "REFUNDED"
            else "VERIFY"
            if status == "PAID"
            else "INITIATE"
        )
        db.add(
            PaymentTransaction(
                id=uuid7(),
                order_id=order.id,
                provider=spec["provider"],
                idempotency_key=f"seed:{spec['order_number']}",
                provider_ref=spec["provider_ref"],
                event_type=event_type,
                status=tx_status,
                amount_npr=paid_course.price_npr,
                raw_response={"seeded": True},
            )
        )

        if status in ("PAID", "REFUNDED"):
            existing_enrollment = (
                await db.execute(
                    select(Enrollment).where(
                        Enrollment.user_id == user.id,
                        Enrollment.course_id == paid_course.id,
                    )
                )
            ).scalar_one_or_none()
            if existing_enrollment is None:
                db.add(
                    Enrollment(
                        id=uuid7(),
                        user_id=user.id,
                        course_id=paid_course.id,
                        order_id=order.id,
                        status="ACTIVE" if status == "PAID" else "REVOKED",
                        progress_percent=25 if status == "PAID" else 0,
                        enrolled_at=now,
                        revoked_at=now if status == "REFUNDED" else None,
                    )
                )
        orders_added += 1

    if orders_added > 0:
        await db.commit()
    return orders_added


async def run_seed() -> None:
    """Run all idempotent database seeders."""
    settings = get_settings()
    engine, session_maker = create_db_engine_and_sessionmaker(settings)
    try:
        async with session_maker() as session:
            user, created = await seed_super_admin(session, settings)
            logger.info(
                "seed_super_admin_complete",
                email=user.email,
                created=created,
            )
            skills_added = await seed_skills(session)
            logger.info("seed_skills_complete", added=skills_added)
            categories_added = await seed_job_categories(session)
            logger.info("seed_job_categories_complete", added=categories_added)
            companies_added, jobs_added = await seed_sample_companies_and_jobs(
                session, actor_id=user.id
            )
            logger.info(
                "seed_sample_portal_complete",
                companies_added=companies_added,
                jobs_added=jobs_added,
            )
            courses_added = await seed_sample_courses(session, actor_id=user.id)
            logger.info("seed_sample_courses_complete", courses_added=courses_added)
            candidates_added, applications_added = await seed_sample_applicants(
                session, actor_id=user.id
            )
            logger.info(
                "seed_sample_applicants_complete",
                candidates_added=candidates_added,
                applications_added=applications_added,
            )
            orders_added = await seed_sample_orders(session, actor_id=user.id)
            logger.info("seed_sample_orders_complete", orders_added=orders_added)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(run_seed())
