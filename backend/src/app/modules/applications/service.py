from uuid import UUID

import structlog
from arq.connections import ArqRedis
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.core.config import Settings
from app.core.exceptions import (
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
)
from app.core.pagination import Page, PaginationParams
from app.core.storage import ContentDisposition, StorageService
from app.modules.applications.models import ApplicationStatusHistory, JobApplication
from app.modules.applications.schemas import (
    AdminApplicationDetailResponse,
    AdminApplicationResponse,
    AdminApplicationStatusUpdateRequest,
    ApplicationCreateRequest,
    ApplicationStatusHistoryResponse,
    CandidateApplicationDetailResponse,
    CandidateApplicationResponse,
)
from app.modules.applications.state_machine import (
    ApplicationStatus,
    validate_admin_status_transition,
    validate_candidate_withdrawal,
)
from app.modules.audit.service import record_audit_event
from app.modules.documents.models import CandidateCV
from app.modules.documents.schemas import CVDownloadUrlResponse
from app.modules.jobs.models import Job
from app.modules.jobs.state_machine import JobStatus
from app.modules.notifications.service import enqueue_email
from app.modules.notifications.templates import (
    build_application_received_email,
    build_application_status_email,
)
from app.modules.users.models import User

logger = structlog.get_logger(__name__)


def _clean_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped or None


def _to_history_response(entry: ApplicationStatusHistory) -> ApplicationStatusHistoryResponse:
    return ApplicationStatusHistoryResponse(
        id=entry.id,
        from_status=entry.from_status,
        to_status=entry.to_status,
        changed_by=entry.changed_by,
        changed_by_name=entry.actor.full_name if entry.actor is not None else None,
        note=entry.note,
        created_at=entry.created_at,
    )


def _to_candidate_response(app: JobApplication) -> CandidateApplicationResponse:
    return CandidateApplicationResponse(
        id=app.id,
        job_id=app.job_id,
        job_title=app.job.title,
        job_slug=app.job.slug,
        company_name=app.job.company.name,
        cv_id=app.cv_id,
        cv_title=app.cv.title,
        status=app.status,
        cover_letter=app.cover_letter,
        created_at=app.created_at,
        updated_at=app.updated_at,
    )


def _to_admin_response(app: JobApplication) -> AdminApplicationResponse:
    return AdminApplicationResponse(
        id=app.id,
        job_id=app.job_id,
        job_title=app.job.title,
        job_slug=app.job.slug,
        company_name=app.job.company.name,
        candidate_id=app.candidate_id,
        candidate_name=app.candidate.full_name,
        candidate_email=app.candidate.email,
        cv_id=app.cv_id,
        cv_title=app.cv.title,
        cv_is_deleted=app.cv.deleted_at is not None,
        status=app.status,
        cover_letter=app.cover_letter,
        internal_notes=app.internal_notes,
        created_at=app.created_at,
        updated_at=app.updated_at,
    )


async def _load_application(
    db: AsyncSession,
    *,
    application_id: UUID,
    include_history: bool = False,
) -> JobApplication:
    stmt = (
        select(JobApplication)
        .options(
            joinedload(JobApplication.job).joinedload(Job.company),
            joinedload(JobApplication.cv).joinedload(CandidateCV.file),
            joinedload(JobApplication.candidate),
        )
        .where(JobApplication.id == application_id)
    )
    if include_history:
        stmt = stmt.options(
            selectinload(JobApplication.history).joinedload(ApplicationStatusHistory.actor)
        )
    stmt = stmt.execution_options(populate_existing=True)
    app = (await db.execute(stmt)).scalar_one_or_none()
    if app is None:
        raise NotFoundError("Application not found", code="APPLICATION_NOT_FOUND")
    return app


async def submit_application(
    db: AsyncSession,
    *,
    user: User,
    payload: ApplicationCreateRequest,
    arq_pool: ArqRedis | None,
) -> CandidateApplicationResponse:
    """Submit a new job application with verified CV snapshot and duplicate protection."""
    job_stmt = (
        select(Job)
        .options(joinedload(Job.company))
        .where(Job.id == payload.job_id, Job.deleted_at.is_(None))
    )
    job = (await db.execute(job_stmt)).scalar_one_or_none()
    if job is None:
        raise NotFoundError("Job not found", code="JOB_NOT_FOUND")
    if job.status != JobStatus.PUBLISHED.value:
        raise BadRequestError(
            "This job is not currently accepting applications",
            code="JOB_NOT_ACCEPTING_APPLICATIONS",
        )

    cv_stmt = (
        select(CandidateCV)
        .options(joinedload(CandidateCV.file))
        .where(CandidateCV.id == payload.cv_id, CandidateCV.deleted_at.is_(None))
    )
    cv = (await db.execute(cv_stmt)).scalar_one_or_none()
    if cv is None:
        raise NotFoundError("CV not found", code="CV_NOT_FOUND")
    if cv.candidate_id != user.id:
        raise ForbiddenError("You do not have access to this CV", code="CV_ACCESS_DENIED")
    if cv.file.upload_status != "VERIFIED":
        raise BadRequestError(
            "Only verified CVs can be used to apply for jobs",
            code="CV_NOT_VERIFIED",
        )

    existing_stmt = select(JobApplication.id).where(
        JobApplication.job_id == job.id,
        JobApplication.candidate_id == user.id,
    )
    if (await db.execute(existing_stmt)).scalar_one_or_none() is not None:
        raise ConflictError(
            "You have already applied to this job",
            code="APPLICATION_ALREADY_EXISTS",
        )

    application = JobApplication(
        job_id=job.id,
        candidate_id=user.id,
        cv_id=cv.id,
        cover_letter=_clean_optional_text(payload.cover_letter),
        status=ApplicationStatus.SUBMITTED.value,
    )
    db.add(application)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise ConflictError(
            "You have already applied to this job",
            code="APPLICATION_ALREADY_EXISTS",
        ) from exc

    history = ApplicationStatusHistory(
        application_id=application.id,
        from_status=None,
        to_status=ApplicationStatus.SUBMITTED.value,
        changed_by=user.id,
        note="Application submitted",
    )
    db.add(history)
    await db.execute(
        update(Job).where(Job.id == job.id).values(applications_count=Job.applications_count + 1)
    )
    await db.commit()

    loaded = await _load_application(db, application_id=application.id)

    if arq_pool is not None:
        try:
            rendered = build_application_received_email(
                full_name=user.full_name,
                job_title=job.title,
                company_name=job.company.name,
            )
            await enqueue_email(
                arq_pool,
                to_email=user.email,
                subject=rendered.subject,
                html_body=rendered.html_body,
                text_body=rendered.text_body,
            )
        except Exception as exc:  # pragma: no cover - defensive logging
            logger.warning("enqueue_application_email_failed", error=str(exc))

    return _to_candidate_response(loaded)


async def list_my_applications(
    db: AsyncSession,
    *,
    user_id: UUID,
    params: PaginationParams,
    status_filter: str | None = None,
) -> Page[CandidateApplicationResponse]:
    """List paginated job applications submitted by the authenticated candidate."""
    filters = [JobApplication.candidate_id == user_id]
    if status_filter:
        filters.append(JobApplication.status == status_filter.strip().upper())

    count_stmt = select(func.count()).select_from(JobApplication).where(*filters)
    items_stmt = (
        select(JobApplication)
        .options(
            joinedload(JobApplication.job).joinedload(Job.company),
            joinedload(JobApplication.cv),
        )
        .where(*filters)
        .order_by(JobApplication.created_at.desc(), JobApplication.id.desc())
        .offset(params.offset)
        .limit(params.page_size)
    )

    total = int((await db.execute(count_stmt)).scalar_one())
    rows = (await db.execute(items_stmt)).scalars().unique().all()
    items = [_to_candidate_response(row) for row in rows]
    return Page.build(items, total_items=total, params=params)


async def get_my_application(
    db: AsyncSession,
    *,
    user_id: UUID,
    application_id: UUID,
) -> CandidateApplicationDetailResponse:
    """Return a single candidate application with its full status transition timeline."""
    app = await _load_application(db, application_id=application_id, include_history=True)
    if app.candidate_id != user_id:
        raise ForbiddenError(
            "You do not have access to this application",
            code="APPLICATION_ACCESS_DENIED",
        )
    base = _to_candidate_response(app)
    return CandidateApplicationDetailResponse(
        **base.model_dump(),
        history=[_to_history_response(entry) for entry in app.history],
    )


async def withdraw_my_application(
    db: AsyncSession,
    *,
    user_id: UUID,
    application_id: UUID,
) -> CandidateApplicationResponse:
    """Withdraw an active application belonging to the authenticated candidate."""
    app = await _load_application(db, application_id=application_id)
    if app.candidate_id != user_id:
        raise ForbiddenError(
            "You do not have access to this application",
            code="APPLICATION_ACCESS_DENIED",
        )

    validate_candidate_withdrawal(app.status)
    previous_status = app.status
    app.status = ApplicationStatus.WITHDRAWN.value
    db.add(
        ApplicationStatusHistory(
            application_id=app.id,
            from_status=previous_status,
            to_status=ApplicationStatus.WITHDRAWN.value,
            changed_by=user_id,
            note="Withdrawn by candidate",
        )
    )
    await db.commit()
    reloaded = await _load_application(db, application_id=app.id)
    return _to_candidate_response(reloaded)


async def list_admin_applications(
    db: AsyncSession,
    *,
    params: PaginationParams,
    job_id: UUID | None = None,
    status_filter: str | None = None,
    q: str | None = None,
) -> Page[AdminApplicationResponse]:
    """List paginated applications for the admin applicant tracking pipeline."""
    stmt = (
        select(JobApplication)
        .join(JobApplication.job)
        .join(JobApplication.candidate)
        .options(
            joinedload(JobApplication.job).joinedload(Job.company),
            joinedload(JobApplication.cv),
            joinedload(JobApplication.candidate),
        )
    )
    count_stmt = (
        select(func.count())
        .select_from(JobApplication)
        .join(JobApplication.job)
        .join(JobApplication.candidate)
    )

    conditions = []
    if job_id is not None:
        conditions.append(JobApplication.job_id == job_id)
    if status_filter:
        conditions.append(JobApplication.status == status_filter.strip().upper())
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        conditions.append(
            or_(
                User.full_name.ilike(pattern),
                User.email.ilike(pattern),
                Job.title.ilike(pattern),
            )
        )

    for cond in conditions:
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = int((await db.execute(count_stmt)).scalar_one())
    rows = (
        (
            await db.execute(
                stmt.order_by(JobApplication.created_at.desc(), JobApplication.id.desc())
                .offset(params.offset)
                .limit(params.page_size)
            )
        )
        .scalars()
        .unique()
        .all()
    )
    items = [_to_admin_response(row) for row in rows]
    return Page.build(items, total_items=total, params=params)


async def get_admin_application(
    db: AsyncSession,
    *,
    application_id: UUID,
) -> AdminApplicationDetailResponse:
    """Return full admin view of an application including status transition history."""
    app = await _load_application(db, application_id=application_id, include_history=True)
    base = _to_admin_response(app)
    return AdminApplicationDetailResponse(
        **base.model_dump(),
        history=[_to_history_response(entry) for entry in app.history],
    )


async def update_admin_application_status(
    db: AsyncSession,
    *,
    admin_user: User,
    application_id: UUID,
    payload: AdminApplicationStatusUpdateRequest,
    ip_address: str | None,
    arq_pool: ArqRedis | None,
) -> AdminApplicationDetailResponse:
    """Transition an application's status atomically with history, audit log, and email."""
    app = await _load_application(db, application_id=application_id, include_history=True)
    target_status = payload.status.value
    validate_admin_status_transition(app.status, target_status)

    previous_status = app.status
    note = _clean_optional_text(payload.note)
    app.status = target_status
    if payload.internal_notes is not None:
        app.internal_notes = _clean_optional_text(payload.internal_notes)

    db.add(
        ApplicationStatusHistory(
            application_id=app.id,
            from_status=previous_status,
            to_status=target_status,
            changed_by=admin_user.id,
            note=note,
        )
    )
    await record_audit_event(
        db,
        actor_id=admin_user.id,
        action="application.status_updated",
        resource_type="job_application",
        resource_id=str(app.id),
        metadata={
            "job_id": str(app.job_id),
            "candidate_id": str(app.candidate_id),
            "from_status": previous_status,
            "to_status": target_status,
            "note": note,
        },
        ip_address=ip_address,
    )
    await db.commit()

    if arq_pool is not None:
        try:
            rendered = build_application_status_email(
                full_name=app.candidate.full_name,
                job_title=app.job.title,
                company_name=app.job.company.name,
                new_status=target_status,
                note=note,
            )
            await enqueue_email(
                arq_pool,
                to_email=app.candidate.email,
                subject=rendered.subject,
                html_body=rendered.html_body,
                text_body=rendered.text_body,
            )
        except Exception as exc:  # pragma: no cover - defensive logging
            logger.warning("enqueue_application_status_email_failed", error=str(exc))

    reloaded = await _load_application(db, application_id=app.id, include_history=True)
    base = _to_admin_response(reloaded)
    return AdminApplicationDetailResponse(
        **base.model_dump(),
        history=[_to_history_response(entry) for entry in reloaded.history],
    )


async def update_admin_application_notes(
    db: AsyncSession,
    *,
    admin_user: User,
    application_id: UUID,
    internal_notes: str | None,
    ip_address: str | None,
) -> AdminApplicationDetailResponse:
    """Update internal recruiter notes on an application with audit logging."""
    app = await _load_application(db, application_id=application_id, include_history=True)
    app.internal_notes = _clean_optional_text(internal_notes)
    await record_audit_event(
        db,
        actor_id=admin_user.id,
        action="application.notes_updated",
        resource_type="job_application",
        resource_id=str(app.id),
        metadata={"job_id": str(app.job_id), "candidate_id": str(app.candidate_id)},
        ip_address=ip_address,
    )
    await db.commit()
    reloaded = await _load_application(db, application_id=app.id, include_history=True)
    base = _to_admin_response(reloaded)
    return AdminApplicationDetailResponse(
        **base.model_dump(),
        history=[_to_history_response(entry) for entry in reloaded.history],
    )


async def get_admin_application_cv_download_url(
    db: AsyncSession,
    *,
    admin_user: User,
    application_id: UUID,
    storage: StorageService,
    settings: Settings,
    ip_address: str | None,
    disposition: ContentDisposition = "attachment",
) -> CVDownloadUrlResponse:
    """Issue a short-lived presigned GET URL for an applicant's CV (ADR-03) and audit it."""
    app = await _load_application(db, application_id=application_id)
    cv = app.cv
    if cv.file.upload_status != "VERIFIED":
        raise BadRequestError("CV file is not available for download", code="CV_NOT_VERIFIED")

    audit_action = (
        "candidate_cv.admin_previewed"
        if disposition == "inline"
        else "candidate_cv.admin_downloaded"
    )
    await record_audit_event(
        db,
        actor_id=admin_user.id,
        action=audit_action,
        resource_type="candidate_cv",
        resource_id=str(cv.id),
        metadata={
            "application_id": str(app.id),
            "job_id": str(app.job_id),
            "candidate_id": str(app.candidate_id),
            "cv_is_deleted": cv.deleted_at is not None,
            "disposition": disposition,
        },
        ip_address=ip_address,
    )
    await db.commit()

    url = await storage.create_presigned_get_url(
        bucket_type="PRIVATE",
        storage_key=cv.file.storage_key,
        filename=cv.file.original_filename,
        content_type=cv.file.content_type,
        disposition=disposition,
    )
    return CVDownloadUrlResponse(
        download_url=url,
        expires_in=settings.B2_PRESIGNED_GET_EXPIRE_SECONDS,
        filename=cv.file.original_filename,
    )
