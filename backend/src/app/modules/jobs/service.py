import re
from datetime import UTC, datetime
from uuid import UUID

import structlog
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import ColumnElement, delete, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import uuid7
from app.core.exceptions import NotFoundError, ValidationAppError
from app.core.pagination import Page, PaginationParams
from app.core.sanitizer import sanitize_html
from app.core.storage import StorageService
from app.modules.audit.service import record_audit_event
from app.modules.candidates.models import Skill
from app.modules.companies.models import Company
from app.modules.companies.service import to_company_summary
from app.modules.jobs.models import Job, JobCategory, JobDailyStat, JobSkill, SavedJob
from app.modules.jobs.queries import PublicJobSearchFilters, build_public_jobs_query
from app.modules.jobs.schemas import (
    AdminJobResponse,
    JobCategoryResponse,
    JobCreateRequest,
    JobDetail,
    JobSkillItem,
    JobSummary,
    JobTransitionRequest,
    JobUpdateRequest,
)
from app.modules.jobs.state_machine import JobStatus, validate_job_transition

logger = structlog.get_logger(__name__)

_SLUG_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")


def _slugify(value: str, *, fallback: str = "job") -> str:
    slug = _SLUG_NON_ALNUM_RE.sub("-", value.lower().strip()).strip("-")
    return slug[:200] if slug else fallback


async def _ensure_unique_job_slug(db: AsyncSession, title: str) -> str:
    base = _slugify(title)
    existing = (await db.execute(select(Job.id).where(Job.slug == base))).scalar_one_or_none()
    if existing is None:
        return base
    return f"{base}-{str(uuid7())[:8]}"


def _to_job_summary(job: Job, storage: StorageService) -> JobSummary:
    return JobSummary(
        id=job.id,
        slug=job.slug,
        title=job.title,
        company=to_company_summary(job.company, storage),
        category=JobCategoryResponse.model_validate(job.category) if job.category else None,
        location=job.location,
        work_mode=job.work_mode,
        job_type=job.job_type,
        experience_level=job.experience_level,
        salary_min=job.salary_min,
        salary_max=job.salary_max,
        salary_currency=job.salary_currency,
        is_salary_visible=job.is_salary_visible,
        is_featured=job.is_featured,
        status=job.status,
        published_at=job.published_at,
        expires_at=job.expires_at,
    )


def _to_job_detail(
    job: Job,
    storage: StorageService,
    *,
    is_saved: bool = False,
) -> JobDetail:
    skill_items = [
        JobSkillItem(id=js.skill.id, name=js.skill.name, slug=js.skill.slug) for js in job.skills
    ]
    return JobDetail(
        **_to_job_summary(job, storage).model_dump(),
        description_html=job.description_html,
        requirements_html=job.requirements_html,
        responsibilities_html=job.responsibilities_html,
        skills=[item.name for item in skill_items],
        skill_items=skill_items,
        views_count=job.views_count,
        is_saved=is_saved,
    )


def _to_admin_job_response(job: Job, storage: StorageService) -> AdminJobResponse:
    return AdminJobResponse(
        **_to_job_detail(job, storage).model_dump(),
        created_by=job.created_by,
        applications_count=job.applications_count,
        created_at=job.created_at,
        updated_at=job.updated_at,
    )


async def _load_job_with_relations(db: AsyncSession, job_id: UUID) -> Job:
    stmt = (
        select(Job)
        .options(
            selectinload(Job.company).selectinload(Company.logo_file),
            selectinload(Job.category),
            selectinload(Job.skills).selectinload(JobSkill.skill),
        )
        .where(Job.id == job_id, Job.deleted_at.is_(None))
        .execution_options(populate_existing=True)
    )
    job = (await db.execute(stmt)).scalar_one_or_none()
    if job is None:
        raise NotFoundError("Job not found", code="JOB_NOT_FOUND")
    return job


async def _validate_company_and_category(
    db: AsyncSession,
    *,
    company_id: UUID,
    category_id: UUID | None,
) -> None:
    company_exists = (
        await db.execute(
            select(Company.id).where(Company.id == company_id, Company.deleted_at.is_(None))
        )
    ).scalar_one_or_none()
    if company_exists is None:
        raise NotFoundError("Company not found", code="COMPANY_NOT_FOUND")

    if category_id is not None:
        cat_exists = (
            await db.execute(select(JobCategory.id).where(JobCategory.id == category_id))
        ).scalar_one_or_none()
        if cat_exists is None:
            raise NotFoundError("Job category not found", code="CATEGORY_NOT_FOUND")


async def _sync_job_skills(db: AsyncSession, job_id: UUID, skill_ids: list[UUID]) -> None:
    unique_ids = list(dict.fromkeys(skill_ids))
    if unique_ids:
        found = set(
            (await db.execute(select(Skill.id).where(Skill.id.in_(unique_ids)))).scalars().all()
        )
        missing = [str(sid) for sid in unique_ids if sid not in found]
        if missing:
            raise ValidationAppError(
                "One or more skill_ids do not exist",
                code="INVALID_SKILL_IDS",
                details={"missing_skill_ids": missing},
            )

    await db.execute(delete(JobSkill).where(JobSkill.job_id == job_id))
    for sid in unique_ids:
        db.add(JobSkill(job_id=job_id, skill_id=sid))


async def list_job_categories(db: AsyncSession) -> list[JobCategoryResponse]:
    """List all job categories ordered by name."""
    stmt = select(JobCategory).order_by(JobCategory.name.asc())
    rows = list((await db.execute(stmt)).scalars().all())
    return [JobCategoryResponse.model_validate(row) for row in rows]


async def list_public_jobs(
    db: AsyncSession,
    *,
    filters: PublicJobSearchFilters,
    params: PaginationParams,
    storage: StorageService,
) -> Page[JobSummary]:
    """Search and filter published jobs with PostgreSQL FTS and trigram matching."""
    count_stmt, data_stmt = build_public_jobs_query(filters)
    total_items = int((await db.execute(count_stmt)).scalar_one())
    rows = list(
        (await db.execute(data_stmt.offset(params.offset).limit(params.page_size))).scalars().all()
    )
    items = [_to_job_summary(job, storage) for job in rows]
    return Page.build(items, total_items=total_items, params=params)


async def get_public_job_by_slug(
    db: AsyncSession,
    *,
    slug: str,
    storage: StorageService,
    viewer_user_id: UUID | None = None,
) -> JobDetail:
    """Return a PUBLISHED or EXPIRED job by slug (SEO-preserving 200 OK for expired roles)."""
    stmt = (
        select(Job)
        .join(Company, Job.company_id == Company.id)
        .options(
            selectinload(Job.company).selectinload(Company.logo_file),
            selectinload(Job.category),
            selectinload(Job.skills).selectinload(JobSkill.skill),
        )
        .where(
            Job.slug == slug,
            Job.deleted_at.is_(None),
            Company.deleted_at.is_(None),
            Job.status.in_((JobStatus.PUBLISHED.value, JobStatus.EXPIRED.value)),
        )
    )
    job = (await db.execute(stmt)).scalar_one_or_none()
    if job is None:
        raise NotFoundError("Job not found", code="JOB_NOT_FOUND")

    is_saved = False
    if viewer_user_id is not None:
        saved_row = (
            await db.execute(
                select(SavedJob.job_id).where(
                    SavedJob.user_id == viewer_user_id,
                    SavedJob.job_id == job.id,
                )
            )
        ).scalar_one_or_none()
        is_saved = saved_row is not None

    return _to_job_detail(job, storage, is_saved=is_saved)


async def record_job_view(
    db: AsyncSession,
    *,
    slug: str,
    redis: Redis,
    viewer_key: str,
) -> None:
    """Buffer job view increments in Redis with 1-hour unique dedupe (fail-open)."""
    stmt = select(Job.id).where(
        Job.slug == slug,
        Job.deleted_at.is_(None),
        Job.status.in_((JobStatus.PUBLISHED.value, JobStatus.EXPIRED.value)),
    )
    job_id = (await db.execute(stmt)).scalar_one_or_none()
    if job_id is None:
        raise NotFoundError("Job not found", code="JOB_NOT_FOUND")

    dedupe_key = f"views:dedupe:{job_id}:{viewer_key}"
    try:
        is_unique = bool(await redis.set(dedupe_key, "1", ex=3600, nx=True))
        pipe = redis.pipeline()
        pipe.incr(f"views:job:{job_id}")
        if is_unique:
            pipe.incr(f"views:job_unique:{job_id}")
        await pipe.execute()
    except (RedisError, TimeoutError, OSError) as exc:
        logger.warning("job_view_buffer_failed", job_id=str(job_id), error=str(exc))


async def flush_buffered_job_views(db: AsyncSession, redis: Redis) -> int:
    """Drain Redis views:job:* counters atomically and flush them to PostgreSQL."""
    total_keys = [key async for key in redis.scan_iter(match="views:job:*")]
    if not total_keys:
        return 0

    today = datetime.now(UTC).date()
    flushed_jobs = 0
    for total_key in total_keys:
        job_id_str = total_key.removeprefix("views:job:")
        try:
            job_id = UUID(job_id_str)
        except ValueError:
            continue

        unique_key = f"views:job_unique:{job_id}"
        pipe = redis.pipeline()
        pipe.getdel(total_key)
        pipe.getdel(unique_key)
        raw_total, raw_unique = await pipe.execute()

        total_inc = int(raw_total or 0)
        unique_inc = int(raw_unique or 0)
        if total_inc <= 0 and unique_inc <= 0:
            continue

        if total_inc > 0:
            await db.execute(
                update(Job).where(Job.id == job_id).values(views_count=Job.views_count + total_inc)
            )

        upsert_stmt = (
            pg_insert(JobDailyStat)
            .values(
                job_id=job_id,
                stat_date=today,
                views_count=total_inc,
                unique_views_count=unique_inc,
                applications_count=0,
            )
            .on_conflict_do_update(
                index_elements=[JobDailyStat.job_id, JobDailyStat.stat_date],
                set_={
                    "views_count": JobDailyStat.views_count + total_inc,
                    "unique_views_count": JobDailyStat.unique_views_count + unique_inc,
                },
            )
        )
        await db.execute(upsert_stmt)
        flushed_jobs += 1

    if flushed_jobs > 0:
        await db.commit()
    return flushed_jobs


async def list_saved_jobs(
    db: AsyncSession,
    *,
    user_id: UUID,
    params: PaginationParams,
    storage: StorageService,
) -> Page[JobSummary]:
    """List jobs bookmarked by the authenticated candidate."""
    base_filter = (
        SavedJob.user_id == user_id,
        Job.deleted_at.is_(None),
        Company.deleted_at.is_(None),
        Job.status.in_((JobStatus.PUBLISHED.value, JobStatus.EXPIRED.value)),
    )
    count_stmt = (
        select(func.count(SavedJob.job_id))
        .join(Job, Job.id == SavedJob.job_id)
        .join(Company, Company.id == Job.company_id)
        .where(*base_filter)
    )
    total_items = int((await db.execute(count_stmt)).scalar_one())

    stmt = (
        select(Job)
        .join(SavedJob, SavedJob.job_id == Job.id)
        .join(Company, Company.id == Job.company_id)
        .options(
            selectinload(Job.company).selectinload(Company.logo_file),
            selectinload(Job.category),
        )
        .where(*base_filter)
        .order_by(SavedJob.created_at.desc())
        .offset(params.offset)
        .limit(params.page_size)
    )
    rows = list((await db.execute(stmt)).scalars().all())
    return Page.build(
        [_to_job_summary(j, storage) for j in rows],
        total_items=total_items,
        params=params,
    )


async def save_job(db: AsyncSession, *, user_id: UUID, job_id: UUID) -> None:
    """Idempotently bookmark a published job for a candidate."""
    exists = (
        await db.execute(
            select(Job.id).where(
                Job.id == job_id,
                Job.deleted_at.is_(None),
                Job.status == JobStatus.PUBLISHED.value,
            )
        )
    ).scalar_one_or_none()
    if exists is None:
        raise NotFoundError("Published job not found", code="JOB_NOT_FOUND")

    stmt = (
        pg_insert(SavedJob)
        .values(user_id=user_id, job_id=job_id)
        .on_conflict_do_nothing(index_elements=[SavedJob.user_id, SavedJob.job_id])
    )
    await db.execute(stmt)
    await db.commit()


async def unsave_job(db: AsyncSession, *, user_id: UUID, job_id: UUID) -> None:
    """Remove a job bookmark (idempotent)."""
    await db.execute(delete(SavedJob).where(SavedJob.user_id == user_id, SavedJob.job_id == job_id))
    await db.commit()


async def list_admin_jobs(
    db: AsyncSession,
    *,
    params: PaginationParams,
    storage: StorageService,
    status_filter: str | None = None,
    company_id: UUID | None = None,
    q: str | None = None,
) -> Page[AdminJobResponse]:
    """List all non-deleted jobs for the admin console."""
    filters: list[ColumnElement[bool]] = [Job.deleted_at.is_(None)]
    if status_filter:
        filters.append(Job.status == status_filter)
    if company_id is not None:
        filters.append(Job.company_id == company_id)
    if q and q.strip():
        filters.append(Job.title.ilike(f"%{q.strip()}%"))

    total_items = int((await db.execute(select(func.count(Job.id)).where(*filters))).scalar_one())
    stmt = (
        select(Job)
        .options(
            selectinload(Job.company).selectinload(Company.logo_file),
            selectinload(Job.category),
            selectinload(Job.skills).selectinload(JobSkill.skill),
        )
        .where(*filters)
        .order_by(Job.created_at.desc())
        .offset(params.offset)
        .limit(params.page_size)
    )
    rows = list((await db.execute(stmt)).scalars().all())
    return Page.build(
        [_to_admin_job_response(job, storage) for job in rows],
        total_items=total_items,
        params=params,
    )


async def get_admin_job(
    db: AsyncSession,
    *,
    job_id: UUID,
    storage: StorageService,
) -> AdminJobResponse:
    """Retrieve a single job for the admin console."""
    job = await _load_job_with_relations(db, job_id)
    return _to_admin_job_response(job, storage)


async def create_job(
    db: AsyncSession,
    *,
    payload: JobCreateRequest,
    actor_id: UUID,
    storage: StorageService,
    ip_address: str | None = None,
) -> AdminJobResponse:
    """Create a job posting with nh3 HTML sanitization and optional immediate/scheduled publish."""
    await _validate_company_and_category(
        db, company_id=payload.company_id, category_id=payload.category_id
    )

    clean_desc = sanitize_html(payload.description_html) or ""
    if len(clean_desc.strip()) < 3:
        raise ValidationAppError("Job description is required", code="INVALID_DESCRIPTION")

    published_at = payload.published_at
    expires_at = payload.expires_at
    if payload.status != JobStatus.DRAFT.value:
        published_at, expires_at = validate_job_transition(
            JobStatus.DRAFT.value,
            payload.status,
            published_at=published_at,
            expires_at=expires_at,
        )

    slug = await _ensure_unique_job_slug(db, payload.title)
    job = Job(
        slug=slug,
        title=payload.title.strip(),
        company_id=payload.company_id,
        category_id=payload.category_id,
        created_by=actor_id,
        description_html=clean_desc,
        requirements_html=sanitize_html(payload.requirements_html),
        responsibilities_html=sanitize_html(payload.responsibilities_html),
        location=payload.location.strip() if payload.location else None,
        work_mode=payload.work_mode,
        job_type=payload.job_type,
        experience_level=payload.experience_level,
        salary_min=payload.salary_min,
        salary_max=payload.salary_max,
        salary_currency=payload.salary_currency.upper(),
        is_salary_visible=payload.is_salary_visible,
        status=payload.status,
        is_featured=payload.is_featured,
        published_at=published_at,
        expires_at=expires_at,
    )
    db.add(job)
    await db.flush()

    if payload.skill_ids:
        await _sync_job_skills(db, job.id, payload.skill_ids)

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="job.created",
        resource_type="job",
        resource_id=str(job.id),
        metadata={"title": job.title, "status": job.status, "company_id": str(job.company_id)},
        ip_address=ip_address,
    )
    await db.commit()
    loaded = await _load_job_with_relations(db, job.id)
    return _to_admin_job_response(loaded, storage)


async def update_job(
    db: AsyncSession,
    *,
    job_id: UUID,
    payload: JobUpdateRequest,
    actor_id: UUID,
    storage: StorageService,
    ip_address: str | None = None,
) -> AdminJobResponse:
    """Update job fields with nh3 sanitization and salary/date validation."""
    job = await _load_job_with_relations(db, job_id)
    updates = payload.model_dump(exclude_unset=True)

    target_company_id = updates.get("company_id", job.company_id)
    target_category_id = updates.get("category_id", job.category_id)
    if "company_id" in updates or "category_id" in updates:
        await _validate_company_and_category(
            db,
            company_id=target_company_id,
            category_id=target_category_id,
        )

    if "title" in updates and updates["title"] is not None:
        job.title = updates["title"].strip()
    if "company_id" in updates and updates["company_id"] is not None:
        job.company_id = updates["company_id"]
    if "category_id" in updates:
        job.category_id = updates["category_id"]
    if "description_html" in updates and updates["description_html"] is not None:
        clean_desc = sanitize_html(updates["description_html"]) or ""
        if len(clean_desc.strip()) < 3:
            raise ValidationAppError("Job description is required", code="INVALID_DESCRIPTION")
        job.description_html = clean_desc
    if "requirements_html" in updates:
        job.requirements_html = sanitize_html(updates["requirements_html"])
    if "responsibilities_html" in updates:
        job.responsibilities_html = sanitize_html(updates["responsibilities_html"])
    if "location" in updates:
        job.location = updates["location"].strip() if updates["location"] else None
    if "work_mode" in updates and updates["work_mode"] is not None:
        job.work_mode = updates["work_mode"]
    if "job_type" in updates and updates["job_type"] is not None:
        job.job_type = updates["job_type"]
    if "experience_level" in updates and updates["experience_level"] is not None:
        job.experience_level = updates["experience_level"]
    if "salary_min" in updates:
        job.salary_min = updates["salary_min"]
    if "salary_max" in updates:
        job.salary_max = updates["salary_max"]
    if (
        job.salary_min is not None
        and job.salary_max is not None
        and job.salary_max < job.salary_min
    ):
        raise ValidationAppError(
            "salary_max must be greater than or equal to salary_min",
            code="INVALID_SALARY_RANGE",
        )
    if "salary_currency" in updates and updates["salary_currency"] is not None:
        job.salary_currency = updates["salary_currency"].upper()
    if "is_salary_visible" in updates and updates["is_salary_visible"] is not None:
        job.is_salary_visible = updates["is_salary_visible"]
    if "is_featured" in updates and updates["is_featured"] is not None:
        job.is_featured = updates["is_featured"]
    if "published_at" in updates:
        job.published_at = updates["published_at"]
    if "expires_at" in updates:
        job.expires_at = updates["expires_at"]

    if (
        job.published_at is not None
        and job.expires_at is not None
        and job.expires_at <= job.published_at
    ):
        raise ValidationAppError(
            "expires_at must be later than published_at",
            code="INVALID_EXPIRES_AT",
        )

    if "skill_ids" in updates and updates["skill_ids"] is not None:
        await _sync_job_skills(db, job.id, updates["skill_ids"])

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="job.updated",
        resource_type="job",
        resource_id=str(job.id),
        metadata={"updated_fields": sorted(updates.keys())},
        ip_address=ip_address,
    )
    await db.commit()
    loaded = await _load_job_with_relations(db, job.id)
    return _to_admin_job_response(loaded, storage)


async def transition_job_status(
    db: AsyncSession,
    *,
    job_id: UUID,
    payload: JobTransitionRequest,
    actor_id: UUID,
    storage: StorageService,
    ip_address: str | None = None,
) -> AdminJobResponse:
    """Validate and apply a lifecycle status transition on a job posting."""
    job = await _load_job_with_relations(db, job_id)
    previous_status = job.status

    candidate_published = (
        payload.published_at if payload.published_at is not None else job.published_at
    )
    candidate_expires = payload.expires_at if payload.expires_at is not None else job.expires_at

    resolved_published, resolved_expires = validate_job_transition(
        previous_status,
        payload.status,
        published_at=candidate_published,
        expires_at=candidate_expires,
    )

    job.status = payload.status
    job.published_at = resolved_published
    job.expires_at = resolved_expires

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="job.status_changed",
        resource_type="job",
        resource_id=str(job.id),
        metadata={"from_status": previous_status, "to_status": job.status},
        ip_address=ip_address,
    )
    await db.commit()
    loaded = await _load_job_with_relations(db, job.id)
    return _to_admin_job_response(loaded, storage)


async def soft_delete_job(
    db: AsyncSession,
    *,
    job_id: UUID,
    actor_id: UUID,
    ip_address: str | None = None,
) -> None:
    """Soft-delete a job posting and record an audit event."""
    job = await _load_job_with_relations(db, job_id)
    job.deleted_at = datetime.now(UTC)

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="job.deleted",
        resource_type="job",
        resource_id=str(job.id),
        metadata={"title": job.title, "status": job.status},
        ip_address=ip_address,
    )
    await db.commit()


async def sync_scheduled_and_expired_jobs(
    db: AsyncSession,
    *,
    now: datetime | None = None,
) -> tuple[int, int]:
    """Publish due SCHEDULED jobs and expire due PUBLISHED jobs (ARQ 5-minute cron)."""
    clock = now or datetime.now(UTC)

    publish_stmt = (
        update(Job)
        .where(
            Job.deleted_at.is_(None),
            Job.status == JobStatus.SCHEDULED.value,
            Job.published_at.is_not(None),
            Job.published_at <= clock,
        )
        .values(status=JobStatus.PUBLISHED.value)
        .returning(Job.id)
    )
    published_ids = list((await db.execute(publish_stmt)).scalars().all())

    expire_stmt = (
        update(Job)
        .where(
            Job.deleted_at.is_(None),
            Job.status == JobStatus.PUBLISHED.value,
            Job.expires_at.is_not(None),
            Job.expires_at <= clock,
        )
        .values(status=JobStatus.EXPIRED.value)
        .returning(Job.id)
    )
    expired_ids = list((await db.execute(expire_stmt)).scalars().all())

    if published_ids or expired_ids:
        await db.commit()

    return len(published_ids), len(expired_ids)
