import hashlib
from datetime import UTC, datetime
from uuid import UUID

import structlog
from arq.connections import ArqRedis
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.core.config import Settings
from app.core.database import uuid7
from app.core.exceptions import BadRequestError, ForbiddenError, NotFoundError
from app.core.storage import ContentDisposition, StorageService, sanitize_filename
from app.modules.documents.models import CandidateCV, FileRecord
from app.modules.documents.schemas import (
    CandidateCVResponse,
    CVDownloadUrlResponse,
    CVUploadIntentRequest,
    CVUploadIntentResponse,
)

logger = structlog.get_logger(__name__)

_PDF_MAGIC_BYTES = b"%PDF-"


def _to_cv_response(cv: CandidateCV) -> CandidateCVResponse:
    return CandidateCVResponse(
        id=cv.id,
        file_id=cv.file_id,
        title=cv.title,
        version_number=cv.version_number,
        is_default=cv.is_default,
        original_filename=cv.file.original_filename,
        content_type=cv.file.content_type,
        size_bytes=cv.file.size_bytes,
        sha256_checksum=cv.file.sha256_checksum,
        upload_status=cv.file.upload_status,
        created_at=cv.created_at,
        verified_at=cv.file.verified_at,
    )


async def _get_owned_cv(
    db: AsyncSession,
    *,
    cv_id: UUID,
    user_id: UUID,
) -> CandidateCV:
    stmt = (
        select(CandidateCV)
        .options(joinedload(CandidateCV.file))
        .where(CandidateCV.id == cv_id, CandidateCV.deleted_at.is_(None))
    )
    cv = (await db.execute(stmt)).scalar_one_or_none()
    if cv is None:
        raise NotFoundError("CV not found", code="CV_NOT_FOUND")
    if cv.candidate_id != user_id:
        raise ForbiddenError("You do not have access to this CV", code="CV_ACCESS_DENIED")
    return cv


async def list_candidate_cvs(db: AsyncSession, *, user_id: UUID) -> list[CandidateCVResponse]:
    """List all active (non-deleted) CVs belonging to the candidate."""
    stmt = (
        select(CandidateCV)
        .options(joinedload(CandidateCV.file))
        .where(CandidateCV.candidate_id == user_id, CandidateCV.deleted_at.is_(None))
        .order_by(CandidateCV.is_default.desc(), CandidateCV.created_at.desc())
    )
    cvs = (await db.execute(stmt)).scalars().all()
    return [_to_cv_response(cv) for cv in cvs]


async def create_cv_upload_intent(
    db: AsyncSession,
    *,
    user_id: UUID,
    payload: CVUploadIntentRequest,
    storage: StorageService,
    settings: Settings,
) -> CVUploadIntentResponse:
    """Create a PENDING file + CV record and return a presigned PUT URL."""
    if payload.size_bytes > settings.CV_MAX_SIZE_BYTES:
        raise BadRequestError(
            f"CV file size must not exceed {settings.CV_MAX_SIZE_BYTES} bytes",
            code="FILE_TOO_LARGE",
        )

    safe_filename = sanitize_filename(payload.filename, fallback="cv.pdf")
    if not safe_filename.lower().endswith(".pdf"):
        safe_filename = f"{safe_filename}.pdf"

    max_ver_stmt = select(func.coalesce(func.max(CandidateCV.version_number), 0)).where(
        CandidateCV.candidate_id == user_id
    )
    next_version = int((await db.execute(max_ver_stmt)).scalar_one()) + 1

    file_id = uuid7()
    storage_key = f"cvs/{user_id}/{file_id}.pdf"

    upload_url = await storage.create_presigned_put_url(
        bucket_type="PRIVATE",
        storage_key=storage_key,
        content_type="application/pdf",
        content_length=payload.size_bytes,
    )

    file_record = FileRecord(
        id=file_id,
        uploaded_by=user_id,
        bucket_type="PRIVATE",
        storage_key=storage_key,
        original_filename=safe_filename,
        content_type="application/pdf",
        size_bytes=payload.size_bytes,
        upload_status="PENDING",
    )
    db.add(file_record)
    await db.flush()

    cv = CandidateCV(
        candidate_id=user_id,
        file_id=file_record.id,
        title=payload.title.strip(),
        version_number=next_version,
        is_default=False,
    )
    db.add(cv)
    await db.commit()
    await db.refresh(cv)

    return CVUploadIntentResponse(
        cv_id=cv.id,
        file_id=file_record.id,
        storage_key=storage_key,
        upload_url=upload_url,
        expires_in=settings.B2_PRESIGNED_PUT_EXPIRE_SECONDS,
        version_number=next_version,
    )


async def confirm_cv_upload(
    db: AsyncSession,
    *,
    user_id: UUID,
    cv_id: UUID,
    storage: StorageService,
    settings: Settings,
) -> CandidateCVResponse:
    """Verify uploaded object size and %PDF- magic bytes before marking VERIFIED."""
    cv = await _get_owned_cv(db, cv_id=cv_id, user_id=user_id)
    file_record = cv.file

    if file_record.upload_status == "VERIFIED":
        return _to_cv_response(cv)

    if file_record.upload_status == "DELETED":
        raise BadRequestError("CV file has been deleted", code="CV_DELETED")

    meta = await storage.head_object(
        bucket_type="PRIVATE",
        storage_key=file_record.storage_key,
    )
    if meta.content_length <= 0 or meta.content_length > settings.CV_MAX_SIZE_BYTES:
        file_record.upload_status = "FAILED"
        await db.commit()
        raise BadRequestError(
            "Uploaded file size is invalid or exceeds limit",
            code="INVALID_PDF_SIZE",
        )

    header = await storage.get_object_bytes(
        bucket_type="PRIVATE",
        storage_key=file_record.storage_key,
        byte_range="bytes=0-4",
    )
    if not header.startswith(_PDF_MAGIC_BYTES):
        file_record.upload_status = "FAILED"
        await db.commit()
        raise BadRequestError(
            "Uploaded file is not a valid PDF document",
            code="INVALID_PDF_FILE",
        )

    full_bytes = await storage.get_object_bytes(
        bucket_type="PRIVATE",
        storage_key=file_record.storage_key,
    )
    checksum = hashlib.sha256(full_bytes).hexdigest()

    file_record.upload_status = "VERIFIED"
    file_record.size_bytes = meta.content_length
    file_record.sha256_checksum = checksum
    file_record.verified_at = datetime.now(UTC)

    existing_default_stmt = select(CandidateCV.id).where(
        CandidateCV.candidate_id == user_id,
        CandidateCV.is_default.is_(True),
        CandidateCV.deleted_at.is_(None),
        CandidateCV.id != cv.id,
    )
    has_default = (await db.execute(existing_default_stmt)).scalar_one_or_none() is not None
    if not has_default:
        cv.is_default = True

    await db.commit()
    await db.refresh(cv)
    await db.refresh(file_record)

    # Recompute profile completeness if candidate profile exists
    from app.modules.candidates.service import recompute_profile_completeness_if_exists

    await recompute_profile_completeness_if_exists(db, user_id=user_id)

    return _to_cv_response(cv)


async def get_cv_download_url(
    db: AsyncSession,
    *,
    user_id: UUID,
    cv_id: UUID,
    storage: StorageService,
    settings: Settings,
    disposition: ContentDisposition = "attachment",
) -> CVDownloadUrlResponse:
    """Issue a short-lived presigned GET URL for a verified CV owned by the user."""
    cv = await _get_owned_cv(db, cv_id=cv_id, user_id=user_id)
    if cv.file.upload_status != "VERIFIED":
        raise BadRequestError("CV file is not verified yet", code="CV_NOT_VERIFIED")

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


async def set_default_cv(
    db: AsyncSession,
    *,
    user_id: UUID,
    cv_id: UUID,
) -> CandidateCVResponse:
    """Mark a verified CV as the candidate's default CV."""
    cv = await _get_owned_cv(db, cv_id=cv_id, user_id=user_id)
    if cv.file.upload_status != "VERIFIED":
        raise BadRequestError("Only verified CVs can be set as default", code="CV_NOT_VERIFIED")

    await db.execute(
        update(CandidateCV)
        .where(
            CandidateCV.candidate_id == user_id,
            CandidateCV.is_default.is_(True),
            CandidateCV.deleted_at.is_(None),
        )
        .values(is_default=False)
    )
    await db.flush()
    cv.is_default = True
    await db.commit()
    await db.refresh(cv)
    return _to_cv_response(cv)


async def soft_delete_cv(
    db: AsyncSession,
    *,
    user_id: UUID,
    cv_id: UUID,
    arq_pool: ArqRedis | None,
) -> None:
    """Soft-delete a CV; preserve B2 file if referenced by applications (ADR-03)."""
    from app.modules.applications.models import JobApplication

    cv = await _get_owned_cv(db, cv_id=cv_id, user_id=user_id)
    has_applications = (
        await db.execute(select(JobApplication.id).where(JobApplication.cv_id == cv.id).limit(1))
    ).scalar_one_or_none() is not None

    now = datetime.now(UTC)
    cv.deleted_at = now
    cv.is_default = False
    storage_key = cv.file.storage_key
    bucket_type = cv.file.bucket_type

    if not has_applications:
        cv.file.upload_status = "DELETED"
        cv.file.deleted_at = now

    await db.commit()

    from app.modules.candidates.service import recompute_profile_completeness_if_exists

    await recompute_profile_completeness_if_exists(db, user_id=user_id)

    if not has_applications and arq_pool is not None:
        try:
            await arq_pool.enqueue_job(
                "delete_b2_object",
                bucket_type=bucket_type,
                storage_key=storage_key,
            )
        except Exception as exc:  # pragma: no cover - defensive logging
            logger.warning("enqueue_delete_b2_object_failed", error=str(exc), key=storage_key)
