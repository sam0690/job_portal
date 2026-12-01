"""companies_and_jobs

Revision ID: 0004_companies_and_jobs
Revises: 0003_candidates_files_cvs
Create Date: 2026-12-01 15:56:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004_companies_and_jobs"
down_revision: str | Sequence[str] | None = "0003_candidates_files_cvs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "companies",
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("slug", sa.String(length=220), nullable=False),
        sa.Column("logo_file_id", sa.UUID(), nullable=True),
        sa.Column("industry", sa.String(length=120), nullable=True),
        sa.Column("website_url", sa.String(length=300), nullable=True),
        sa.Column("location", sa.String(length=150), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["logo_file_id"],
            ["files.id"],
            name=op.f("fk_companies_logo_file_id_files"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_companies")),
        sa.UniqueConstraint("slug", name=op.f("uq_companies_slug")),
    )
    op.create_index(op.f("ix_companies_deleted_at"), "companies", ["deleted_at"], unique=False)

    op.create_table(
        "job_categories",
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("slug", sa.String(length=140), nullable=False),
        sa.Column("parent_id", sa.UUID(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.ForeignKeyConstraint(
            ["parent_id"],
            ["job_categories.id"],
            name=op.f("fk_job_categories_parent_id_job_categories"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_job_categories")),
        sa.UniqueConstraint("slug", name=op.f("uq_job_categories_slug")),
    )

    op.create_table(
        "jobs",
        sa.Column("slug", sa.String(length=240), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("company_id", sa.UUID(), nullable=False),
        sa.Column("category_id", sa.UUID(), nullable=True),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.Column("description_html", sa.Text(), nullable=False),
        sa.Column("requirements_html", sa.Text(), nullable=True),
        sa.Column("responsibilities_html", sa.Text(), nullable=True),
        sa.Column("location", sa.String(length=150), nullable=True),
        sa.Column("work_mode", sa.String(length=20), nullable=False),
        sa.Column("job_type", sa.String(length=20), nullable=False),
        sa.Column("experience_level", sa.String(length=20), nullable=False),
        sa.Column("salary_min", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("salary_max", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column(
            "salary_currency",
            sa.String(length=3),
            server_default="NPR",
            nullable=False,
        ),
        sa.Column(
            "is_salary_visible",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column("status", sa.String(length=20), server_default="DRAFT", nullable=False),
        sa.Column(
            "is_featured",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "search_vector",
            postgresql.TSVECTOR(),
            sa.Computed(
                "setweight(to_tsvector('english', coalesce(title, '')), 'A') || "
                "setweight(to_tsvector('english', coalesce(location, '')), 'B') || "
                "setweight(to_tsvector('english', "
                "regexp_replace(coalesce(description_html, ''), '<[^>]+>', ' ', 'g')), 'C')",
                persisted=True,
            ),
            nullable=False,
        ),
        sa.Column("views_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("applications_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "experience_level IN ('ENTRY', 'MID', 'SENIOR', 'LEAD')",
            name=op.f("ck_jobs_experience_level_valid"),
        ),
        sa.CheckConstraint(
            "job_type IN ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'FREELANCE')",
            name=op.f("ck_jobs_job_type_valid"),
        ),
        sa.CheckConstraint(
            "salary_max IS NULL OR salary_max >= 0",
            name=op.f("ck_jobs_salary_max_non_negative"),
        ),
        sa.CheckConstraint(
            "salary_min IS NULL OR salary_min >= 0",
            name=op.f("ck_jobs_salary_min_non_negative"),
        ),
        sa.CheckConstraint(
            "salary_min IS NULL OR salary_max IS NULL OR salary_max >= salary_min",
            name=op.f("ck_jobs_salary_range_valid"),
        ),
        sa.CheckConstraint(
            "status IN ('DRAFT', 'SCHEDULED', 'PUBLISHED', 'EXPIRED', 'ARCHIVED')",
            name=op.f("ck_jobs_status_valid"),
        ),
        sa.CheckConstraint(
            "work_mode IN ('ONSITE', 'REMOTE', 'HYBRID')",
            name=op.f("ck_jobs_work_mode_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["category_id"],
            ["job_categories.id"],
            name=op.f("fk_jobs_category_id_job_categories"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["company_id"],
            ["companies.id"],
            name=op.f("fk_jobs_company_id_companies"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_jobs_created_by_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_jobs")),
        sa.UniqueConstraint("slug", name=op.f("uq_jobs_slug")),
    )
    op.create_index(op.f("ix_jobs_category_id"), "jobs", ["category_id"], unique=False)
    op.create_index(op.f("ix_jobs_company_id"), "jobs", ["company_id"], unique=False)
    op.create_index(
        "ix_jobs_expires_at",
        "jobs",
        ["expires_at"],
        unique=False,
        postgresql_where=sa.text("status = 'PUBLISHED' AND deleted_at IS NULL"),
    )
    op.create_index(
        "ix_jobs_search_vector",
        "jobs",
        ["search_vector"],
        unique=False,
        postgresql_using="gin",
    )
    op.create_index(
        "ix_jobs_status_published_at",
        "jobs",
        ["status", sa.text("published_at DESC")],
        unique=False,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )
    op.create_index(
        "ix_jobs_title_trgm",
        "jobs",
        ["title"],
        unique=False,
        postgresql_using="gin",
        postgresql_ops={"title": "gin_trgm_ops"},
    )

    op.create_table(
        "job_skills",
        sa.Column("job_id", sa.UUID(), nullable=False),
        sa.Column("skill_id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["job_id"],
            ["jobs.id"],
            name=op.f("fk_job_skills_job_id_jobs"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["skill_id"],
            ["skills.id"],
            name=op.f("fk_job_skills_skill_id_skills"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("job_id", "skill_id", name=op.f("pk_job_skills")),
    )

    op.create_table(
        "saved_jobs",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("job_id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["job_id"],
            ["jobs.id"],
            name=op.f("fk_saved_jobs_job_id_jobs"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_saved_jobs_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", "job_id", name=op.f("pk_saved_jobs")),
    )
    op.create_index(
        "ix_saved_jobs_user_created",
        "saved_jobs",
        ["user_id", sa.text("created_at DESC")],
        unique=False,
    )

    op.create_table(
        "job_daily_stats",
        sa.Column("job_id", sa.UUID(), nullable=False),
        sa.Column("stat_date", sa.Date(), nullable=False),
        sa.Column("views_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("unique_views_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("applications_count", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(
            ["job_id"],
            ["jobs.id"],
            name=op.f("fk_job_daily_stats_job_id_jobs"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("job_id", "stat_date", name=op.f("pk_job_daily_stats")),
    )


def downgrade() -> None:
    op.drop_table("job_daily_stats")
    op.drop_index("ix_saved_jobs_user_created", table_name="saved_jobs")
    op.drop_table("saved_jobs")
    op.drop_table("job_skills")
    op.drop_index("ix_jobs_title_trgm", table_name="jobs", postgresql_using="gin")
    op.drop_index("ix_jobs_status_published_at", table_name="jobs")
    op.drop_index("ix_jobs_search_vector", table_name="jobs", postgresql_using="gin")
    op.drop_index("ix_jobs_expires_at", table_name="jobs")
    op.drop_index(op.f("ix_jobs_company_id"), table_name="jobs")
    op.drop_index(op.f("ix_jobs_category_id"), table_name="jobs")
    op.drop_table("jobs")
    op.drop_table("job_categories")
    op.drop_index(op.f("ix_companies_deleted_at"), table_name="companies")
    op.drop_table("companies")
