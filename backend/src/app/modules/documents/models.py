from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, UUIDPrimaryKeyMixin


class FileRecord(UUIDPrimaryKeyMixin, Base):
    """Metadata and verification state for objects stored in Backblaze B2."""

    __tablename__ = "files"
    __table_args__ = (
        CheckConstraint("bucket_type IN ('PRIVATE', 'PUBLIC')", name="bucket_type_valid"),
        CheckConstraint(
            "upload_status IN ('PENDING', 'VERIFIED', 'FAILED', 'DELETED')",
            name="upload_status_valid",
        ),
        CheckConstraint("size_bytes > 0", name="size_bytes_positive"),
        Index("ix_files_status_created_at", "upload_status", "created_at"),
    )

    uploaded_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    bucket_type: Mapped[str] = mapped_column(String(20), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(512), nullable=False, unique=True)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(120), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    sha256_checksum: Mapped[str | None] = mapped_column(String(64), nullable=True)
    upload_status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="PENDING",
        server_default="PENDING",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CandidateCV(UUIDPrimaryKeyMixin, Base):
    """Candidate CV versions linked to private verified PDF files."""

    __tablename__ = "candidate_cvs"
    __table_args__ = (
        CheckConstraint("version_number >= 1", name="version_number_positive"),
        Index(
            "uq_candidate_default_cv",
            "candidate_id",
            unique=True,
            postgresql_where=text("is_default = TRUE AND deleted_at IS NULL"),
        ),
        Index("ix_candidate_cvs_candidate_created", "candidate_id", "created_at"),
    )

    candidate_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    file_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("files.id", ondelete="RESTRICT"),
        nullable=False,
        unique=True,
    )
    title: Mapped[str] = mapped_column(String(150), nullable=False)
    version_number: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=1,
        server_default="1",
    )
    is_default: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    file: Mapped[FileRecord] = relationship(lazy="raise")
