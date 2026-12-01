import asyncio
from datetime import UTC, datetime
from decimal import Decimal
from typing import TypedDict
from uuid import UUID

import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.database import create_db_engine_and_sessionmaker
from app.core.security import hash_password
from app.modules.audit.service import record_audit_event
from app.modules.candidates.models import Skill
from app.modules.companies.models import Company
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
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(run_seed())
