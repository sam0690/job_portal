"""job_applications

Revision ID: 0005_job_applications
Revises: 0004_companies_and_jobs
Create Date: 2026-12-01 16:43:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005_job_applications"
down_revision: str | Sequence[str] | None = "0004_companies_and_jobs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_STATUS_CHECK = (
    "('SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', "
    "'OFFERED', 'HIRED', 'REJECTED', 'WITHDRAWN')"
)


def upgrade() -> None:
    op.create_table(
        "job_applications",
        sa.Column("job_id", sa.UUID(), nullable=False),
        sa.Column("candidate_id", sa.UUID(), nullable=False),
        sa.Column("cv_id", sa.UUID(), nullable=False),
        sa.Column("cover_letter", sa.Text(), nullable=True),
        sa.Column(
            "status",
            sa.String(length=30),
            server_default="SUBMITTED",
            nullable=False,
        ),
        sa.Column("internal_notes", sa.Text(), nullable=True),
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
        sa.CheckConstraint(f"status IN {_STATUS_CHECK}", name="ck_job_applications_status_valid"),
        sa.ForeignKeyConstraint(["candidate_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["cv_id"], ["candidate_cvs.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["job_id"], ["jobs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "job_id",
            "candidate_id",
            name="uq_job_applications_job_candidate",
        ),
    )
    op.create_index(
        "ix_job_applications_job_status",
        "job_applications",
        ["job_id", "status", sa.text("created_at DESC")],
        unique=False,
    )
    op.create_index(
        "ix_job_applications_candidate_created",
        "job_applications",
        ["candidate_id", sa.text("created_at DESC")],
        unique=False,
    )

    op.create_table(
        "application_status_history",
        sa.Column("application_id", sa.UUID(), nullable=False),
        sa.Column("from_status", sa.String(length=30), nullable=True),
        sa.Column("to_status", sa.String(length=30), nullable=False),
        sa.Column("changed_by", sa.UUID(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.CheckConstraint(
            f"to_status IN {_STATUS_CHECK}",
            name="ck_application_status_history_to_status_valid",
        ),
        sa.ForeignKeyConstraint(["application_id"], ["job_applications.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["changed_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_app_status_history_app_created",
        "application_status_history",
        ["application_id", sa.text("created_at ASC")],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_app_status_history_app_created", table_name="application_status_history")
    op.drop_table("application_status_history")
    op.drop_index("ix_job_applications_candidate_created", table_name="job_applications")
    op.drop_index("ix_job_applications_job_status", table_name="job_applications")
    op.drop_table("job_applications")
