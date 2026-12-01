from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class CVUploadIntentRequest(BaseModel):
    """Request payload to initiate a direct-to-B2 PDF CV upload."""

    title: str = Field(min_length=1, max_length=150)
    filename: str = Field(min_length=1, max_length=255)
    content_type: Literal["application/pdf"] = "application/pdf"
    size_bytes: int = Field(gt=0, le=5 * 1024 * 1024)


class CVUploadIntentResponse(BaseModel):
    """Presigned PUT upload details returned to the browser."""

    cv_id: UUID
    file_id: UUID
    storage_key: str
    upload_url: str
    expires_in: int
    version_number: int


class CandidateCVResponse(BaseModel):
    """Candidate CV metadata joined with its underlying file verification state."""

    id: UUID
    file_id: UUID
    title: str
    version_number: int
    is_default: bool
    original_filename: str
    content_type: str
    size_bytes: int
    sha256_checksum: str | None
    upload_status: str
    created_at: datetime
    verified_at: datetime | None


class CVDownloadUrlResponse(BaseModel):
    """Short-lived presigned GET URL for downloading a private CV."""

    download_url: str
    expires_in: int
    filename: str
