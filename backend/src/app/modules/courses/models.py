from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.modules.documents.models import FileRecord

COURSE_LEVELS: tuple[str, ...] = ("BEGINNER", "INTERMEDIATE", "ADVANCED")
LESSON_CONTENT_TYPES: tuple[str, ...] = ("TEXT", "VIDEO")


class Course(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Admin-managed course with curriculum modules, pricing, and publication state."""

    __tablename__ = "courses"
    __table_args__ = (
        CheckConstraint(
            "level IS NULL OR level IN ('BEGINNER', 'INTERMEDIATE', 'ADVANCED')",
            name="level_valid",
        ),
        CheckConstraint("price_npr >= 0", name="price_non_negative"),
        CheckConstraint(
            "(is_free = TRUE AND price_npr = 0) OR (is_free = FALSE AND price_npr > 0)",
            name="free_price_consistency",
        ),
        Index(
            "ix_courses_published_created",
            "is_published",
            "deleted_at",
            text("created_at DESC"),
        ),
        Index(
            "ix_courses_title_trgm",
            "title",
            postgresql_using="gin",
            postgresql_ops={"title": "gin_trgm_ops"},
        ),
    )

    slug: Mapped[str] = mapped_column(String(200), nullable=False, unique=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    subtitle: Mapped[str | None] = mapped_column(String(500), nullable=True)
    category: Mapped[str | None] = mapped_column(String(100), nullable=True)
    level: Mapped[str | None] = mapped_column(String(50), nullable=True)
    instructor_name: Mapped[str] = mapped_column(String(200), nullable=False)
    instructor_bio: Mapped[str | None] = mapped_column(Text, nullable=True)
    description_html: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default=""
    )
    price_npr: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        nullable=False,
        default=Decimal("0.00"),
        server_default="0.00",
    )
    currency: Mapped[str] = mapped_column(
        String(3),
        nullable=False,
        default="NPR",
        server_default="NPR",
    )
    is_free: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    thumbnail_file_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("files.id", ondelete="SET NULL"),
        nullable=True,
    )
    is_published: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    thumbnail_file: Mapped[FileRecord | None] = relationship("FileRecord", lazy="selectin")
    modules: Mapped[list["CourseModule"]] = relationship(
        "CourseModule",
        back_populates="course",
        cascade="all, delete-orphan",
        order_by="CourseModule.sort_order, CourseModule.created_at",
    )


class CourseModule(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Ordered curriculum section belonging to a course."""

    __tablename__ = "course_modules"
    __table_args__ = (
        CheckConstraint("sort_order >= 0", name="sort_order_non_negative"),
        Index("ix_course_modules_course_order", "course_id", "sort_order", "created_at"),
    )

    course_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("courses.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")

    course: Mapped[Course] = relationship("Course", back_populates="modules")
    lessons: Mapped[list["CourseLesson"]] = relationship(
        "CourseLesson",
        back_populates="module",
        cascade="all, delete-orphan",
        order_by="CourseLesson.sort_order, CourseLesson.created_at",
    )


class CourseLesson(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Ordered lesson within a module supporting rich-text content and ADR-01 video hooks."""

    __tablename__ = "course_lessons"
    __table_args__ = (
        CheckConstraint("content_type IN ('TEXT', 'VIDEO')", name="content_type_valid"),
        CheckConstraint(
            "duration_minutes IS NULL OR duration_minutes >= 0",
            name="duration_non_negative",
        ),
        CheckConstraint("sort_order >= 0", name="sort_order_non_negative"),
        Index("ix_course_lessons_module_order", "module_id", "sort_order", "created_at"),
    )

    module_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("course_modules.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="TEXT",
        server_default="TEXT",
    )
    content_html: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
    media_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    media_provider: Mapped[str | None] = mapped_column(String(50), nullable=True)
    duration_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_preview: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")

    module: Mapped[CourseModule] = relationship("CourseModule", back_populates="lessons")
    resources: Mapped[list["CourseResource"]] = relationship(
        "CourseResource",
        back_populates="lesson",
        cascade="all, delete-orphan",
        order_by="CourseResource.sort_order, CourseResource.created_at",
    )


class CourseResource(UUIDPrimaryKeyMixin, Base):
    """Private downloadable PDF attachment linked to a course lesson."""

    __tablename__ = "course_resources"
    __table_args__ = (
        CheckConstraint("sort_order >= 0", name="sort_order_non_negative"),
        Index("ix_course_resources_lesson_order", "lesson_id", "sort_order", "created_at"),
    )

    lesson_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("course_lessons.id", ondelete="CASCADE"),
        nullable=False,
    )
    file_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("files.id", ondelete="RESTRICT"),
        nullable=False,
        unique=True,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    lesson: Mapped[CourseLesson] = relationship("CourseLesson", back_populates="resources")
    file: Mapped[FileRecord] = relationship("FileRecord", lazy="selectin")
