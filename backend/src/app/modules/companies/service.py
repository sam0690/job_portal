import re
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import Settings
from app.core.database import uuid7
from app.core.exceptions import ConflictError, NotFoundError, ValidationAppError
from app.core.pagination import Page, PaginationParams
from app.core.storage import StorageService, is_valid_image_magic_bytes, sanitize_filename
from app.modules.audit.service import record_audit_event
from app.modules.companies.models import Company
from app.modules.companies.schemas import (
    AdminCompanyResponse,
    CompanyCreateRequest,
    CompanyLogoUploadIntentRequest,
    CompanyLogoUploadIntentResponse,
    CompanyOpenJobItem,
    CompanyPublicDetail,
    CompanySummary,
    CompanyUpdateRequest,
)
from app.modules.documents.models import FileRecord

_SLUG_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")

_ALLOWED_LOGO_CONTENT_TYPES: dict[str, str] = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
}


def _slugify(value: str, *, fallback: str = "company") -> str:
    slug = _SLUG_NON_ALNUM_RE.sub("-", value.lower().strip()).strip("-")
    return slug[:180] if slug else fallback


async def _ensure_unique_company_slug(db: AsyncSession, name: str) -> str:
    base = _slugify(name)
    existing = (
        await db.execute(select(Company.id).where(Company.slug == base))
    ).scalar_one_or_none()
    if existing is None:
        return base
    return f"{base}-{str(uuid7())[:8]}"


def resolve_company_logo_url(company: Company, storage: StorageService) -> str | None:
    """Resolve public URL for a verified company logo if present."""
    if company.logo_file is None or company.logo_file.upload_status != "VERIFIED":
        return None
    return storage.get_public_object_url(company.logo_file.storage_key)


def to_company_summary(company: Company, storage: StorageService) -> CompanySummary:
    """Serialize Company ORM entity to CompanySummary."""
    return CompanySummary(
        id=company.id,
        name=company.name,
        slug=company.slug,
        industry=company.industry,
        location=company.location,
        logo_url=resolve_company_logo_url(company, storage),
    )


def to_admin_company_response(
    company: Company,
    storage: StorageService,
) -> AdminCompanyResponse:
    """Serialize Company ORM entity to AdminCompanyResponse."""
    return AdminCompanyResponse(
        id=company.id,
        name=company.name,
        slug=company.slug,
        industry=company.industry,
        location=company.location,
        website_url=company.website_url,
        description=company.description,
        logo_file_id=company.logo_file_id,
        logo_url=resolve_company_logo_url(company, storage),
        created_at=company.created_at,
        updated_at=company.updated_at,
    )


async def _get_active_company(db: AsyncSession, company_id: UUID) -> Company:
    stmt = (
        select(Company)
        .options(selectinload(Company.logo_file))
        .where(Company.id == company_id, Company.deleted_at.is_(None))
        .execution_options(populate_existing=True)
    )
    company = (await db.execute(stmt)).scalar_one_or_none()
    if company is None:
        raise NotFoundError("Company not found", code="COMPANY_NOT_FOUND")
    return company


async def list_admin_companies(
    db: AsyncSession,
    *,
    params: PaginationParams,
    storage: StorageService,
    q: str | None = None,
) -> Page[AdminCompanyResponse]:
    """List active companies for admin console with optional name/location filter."""
    filters: list[ColumnElement[bool]] = [Company.deleted_at.is_(None)]
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        filters.append(Company.name.ilike(pattern) | Company.location.ilike(pattern))

    count_stmt = select(func.count(Company.id)).where(*filters)
    total_items = int((await db.execute(count_stmt)).scalar_one())

    stmt = (
        select(Company)
        .options(selectinload(Company.logo_file))
        .where(*filters)
        .order_by(Company.created_at.desc())
        .offset(params.offset)
        .limit(params.page_size)
    )
    rows = list((await db.execute(stmt)).scalars().all())
    items = [to_admin_company_response(company, storage) for company in rows]
    return Page.build(items, total_items=total_items, params=params)


async def get_admin_company(
    db: AsyncSession,
    *,
    company_id: UUID,
    storage: StorageService,
) -> AdminCompanyResponse:
    """Retrieve a single active company by ID for admin console."""
    company = await _get_active_company(db, company_id)
    return to_admin_company_response(company, storage)


async def create_company(
    db: AsyncSession,
    *,
    payload: CompanyCreateRequest,
    actor_id: UUID,
    storage: StorageService,
    ip_address: str | None = None,
) -> AdminCompanyResponse:
    """Create a new company profile and record an audit event."""
    slug = await _ensure_unique_company_slug(db, payload.name)
    company = Company(
        name=payload.name.strip(),
        slug=slug,
        industry=payload.industry.strip() if payload.industry else None,
        website_url=str(payload.website_url) if payload.website_url else None,
        location=payload.location.strip() if payload.location else None,
        description=payload.description.strip() if payload.description else None,
    )
    db.add(company)
    await db.flush()

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="company.created",
        resource_type="company",
        resource_id=str(company.id),
        metadata={"name": company.name, "slug": company.slug},
        ip_address=ip_address,
    )
    await db.commit()
    company = await _get_active_company(db, company.id)
    return to_admin_company_response(company, storage)


async def update_company(
    db: AsyncSession,
    *,
    company_id: UUID,
    payload: CompanyUpdateRequest,
    actor_id: UUID,
    storage: StorageService,
    ip_address: str | None = None,
) -> AdminCompanyResponse:
    """Update an existing company profile and record an audit event."""
    company = await _get_active_company(db, company_id)
    updates = payload.model_dump(exclude_unset=True)
    if "name" in updates and updates["name"] is not None:
        company.name = updates["name"].strip()
    if "industry" in updates:
        company.industry = updates["industry"].strip() if updates["industry"] else None
    if "website_url" in updates:
        company.website_url = str(updates["website_url"]) if updates["website_url"] else None
    if "location" in updates:
        company.location = updates["location"].strip() if updates["location"] else None
    if "description" in updates:
        company.description = updates["description"].strip() if updates["description"] else None

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="company.updated",
        resource_type="company",
        resource_id=str(company.id),
        metadata={"updated_fields": sorted(updates.keys())},
        ip_address=ip_address,
    )
    await db.commit()
    company = await _get_active_company(db, company.id)
    return to_admin_company_response(company, storage)


async def soft_delete_company(
    db: AsyncSession,
    *,
    company_id: UUID,
    actor_id: UUID,
    ip_address: str | None = None,
) -> None:
    """Soft-delete a company if it has no active published or scheduled jobs."""
    from app.modules.jobs.models import Job

    company = await _get_active_company(db, company_id)
    active_jobs_stmt = select(func.count(Job.id)).where(
        Job.company_id == company.id,
        Job.deleted_at.is_(None),
        Job.status.in_(("PUBLISHED", "SCHEDULED")),
    )
    active_count = int((await db.execute(active_jobs_stmt)).scalar_one())
    if active_count > 0:
        raise ConflictError(
            "Cannot delete a company with published or scheduled jobs",
            code="COMPANY_HAS_ACTIVE_JOBS",
            details={"active_jobs_count": active_count},
        )

    company.deleted_at = datetime.now(UTC)
    await record_audit_event(
        db,
        actor_id=actor_id,
        action="company.deleted",
        resource_type="company",
        resource_id=str(company.id),
        metadata={"name": company.name},
        ip_address=ip_address,
    )
    await db.commit()


async def create_logo_upload_intent(
    db: AsyncSession,
    *,
    company_id: UUID,
    actor_id: UUID,
    payload: CompanyLogoUploadIntentRequest,
    storage: StorageService,
    settings: Settings,
) -> CompanyLogoUploadIntentResponse:
    """Create a PENDING FileRecord in portal-public and return a presigned PUT URL."""
    company = await _get_active_company(db, company_id)
    ext = _ALLOWED_LOGO_CONTENT_TYPES.get(payload.content_type)
    if ext is None:
        raise ValidationAppError(
            "Company logo must be a PNG, JPEG, or WebP image",
            code="INVALID_LOGO_CONTENT_TYPE",
        )
    if payload.size_bytes > settings.COMPANY_LOGO_MAX_SIZE_BYTES:
        raise ValidationAppError(
            f"Company logo exceeds maximum size of {settings.COMPANY_LOGO_MAX_SIZE_BYTES} bytes",
            code="LOGO_TOO_LARGE",
        )

    file_id = uuid7()
    storage_key = f"companies/{company.id}/logo-{file_id}.{ext}"
    safe_name = sanitize_filename(payload.filename, fallback=f"logo.{ext}")

    file_record = FileRecord(
        id=file_id,
        uploaded_by=actor_id,
        bucket_type="PUBLIC",
        storage_key=storage_key,
        original_filename=safe_name,
        content_type=payload.content_type,
        size_bytes=payload.size_bytes,
        upload_status="PENDING",
    )
    db.add(file_record)
    await db.flush()

    upload_url = await storage.create_presigned_put_url(
        bucket_type="PUBLIC",
        storage_key=storage_key,
        content_type=payload.content_type,
        content_length=payload.size_bytes,
    )
    await db.commit()

    return CompanyLogoUploadIntentResponse(
        file_id=file_id,
        upload_url=upload_url,
        storage_key=storage_key,
        expires_in_seconds=settings.B2_PRESIGNED_PUT_EXPIRE_SECONDS,
    )


async def confirm_logo_upload(
    db: AsyncSession,
    *,
    company_id: UUID,
    file_id: UUID,
    actor_id: UUID,
    storage: StorageService,
    settings: Settings,
    ip_address: str | None = None,
) -> AdminCompanyResponse:
    """Verify uploaded logo bytes in B2 and attach it to the company profile."""
    company = await _get_active_company(db, company_id)
    stmt = select(FileRecord).where(
        FileRecord.id == file_id,
        FileRecord.deleted_at.is_(None),
    )
    file_record = (await db.execute(stmt)).scalar_one_or_none()
    expected_prefix = f"companies/{company.id}/logo-"
    if file_record is None or not file_record.storage_key.startswith(expected_prefix):
        raise NotFoundError("Logo upload record not found", code="LOGO_FILE_NOT_FOUND")
    if file_record.upload_status != "PENDING":
        raise ConflictError(
            "Logo upload has already been processed",
            code="LOGO_ALREADY_PROCESSED",
        )

    head = await storage.head_object(
        bucket_type="PUBLIC",
        storage_key=file_record.storage_key,
    )
    if head.content_length <= 0 or head.content_length > settings.COMPANY_LOGO_MAX_SIZE_BYTES:
        file_record.upload_status = "FAILED"
        await db.commit()
        raise ValidationAppError("Uploaded logo size is invalid", code="INVALID_LOGO_SIZE")

    header_bytes = await storage.get_object_bytes(
        bucket_type="PUBLIC",
        storage_key=file_record.storage_key,
        byte_range="bytes=0-11",
    )
    if not is_valid_image_magic_bytes(header_bytes, file_record.content_type):
        file_record.upload_status = "FAILED"
        await db.commit()
        raise ValidationAppError(
            "Uploaded file content does not match a valid PNG, JPEG, or WebP image",
            code="INVALID_IMAGE_MAGIC_BYTES",
        )

    file_record.size_bytes = head.content_length
    file_record.upload_status = "VERIFIED"
    file_record.verified_at = datetime.now(UTC)
    company.logo_file_id = file_record.id

    await record_audit_event(
        db,
        actor_id=actor_id,
        action="company.logo_updated",
        resource_type="company",
        resource_id=str(company.id),
        metadata={"file_id": str(file_record.id)},
        ip_address=ip_address,
    )
    await db.commit()
    company = await _get_active_company(db, company.id)
    return to_admin_company_response(company, storage)


async def get_public_company_by_slug(
    db: AsyncSession,
    *,
    slug: str,
    storage: StorageService,
) -> CompanyPublicDetail:
    """Fetch public company profile and its currently published jobs."""
    from app.modules.jobs.models import Job

    stmt = (
        select(Company)
        .options(selectinload(Company.logo_file))
        .where(Company.slug == slug, Company.deleted_at.is_(None))
    )
    company = (await db.execute(stmt)).scalar_one_or_none()
    if company is None:
        raise NotFoundError("Company not found", code="COMPANY_NOT_FOUND")

    jobs_stmt = (
        select(Job)
        .where(
            Job.company_id == company.id,
            Job.status == "PUBLISHED",
            Job.deleted_at.is_(None),
        )
        .order_by(Job.is_featured.desc(), Job.published_at.desc())
    )
    open_jobs = list((await db.execute(jobs_stmt)).scalars().all())

    return CompanyPublicDetail(
        id=company.id,
        name=company.name,
        slug=company.slug,
        industry=company.industry,
        location=company.location,
        logo_url=resolve_company_logo_url(company, storage),
        website_url=company.website_url,
        description=company.description,
        open_jobs=[
            CompanyOpenJobItem(
                id=j.id,
                slug=j.slug,
                title=j.title,
                location=j.location,
                work_mode=j.work_mode,
                job_type=j.job_type,
                experience_level=j.experience_level,
                salary_min=j.salary_min,
                salary_max=j.salary_max,
                salary_currency=j.salary_currency,
                is_salary_visible=j.is_salary_visible,
                is_featured=j.is_featured,
                published_at=j.published_at,
            )
            for j in open_jobs
        ],
    )
