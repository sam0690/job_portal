from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.analytics.schemas import (
    AdminAnalyticsSummaryResponse,
    ApplicationAnalyticsSummary,
    CandidateAnalyticsSummary,
    CommerceAnalyticsSummary,
    CourseAnalyticsSummary,
    JobAnalyticsSummary,
)
from app.modules.applications.models import JobApplication
from app.modules.applications.state_machine import ALL_APPLICATION_STATUSES
from app.modules.candidates.models import CandidateProfile, ConsentRecord
from app.modules.commerce.models import Order
from app.modules.courses.models import Course
from app.modules.documents.models import CandidateCV
from app.modules.enrollments.models import Enrollment
from app.modules.jobs.models import Job, JobDailyStat
from app.modules.jobs.state_machine import JobStatus


async def get_admin_analytics_summary(db: AsyncSession) -> AdminAnalyticsSummaryResponse:
    """Aggregate platform-wide operational metrics for the admin dashboard."""
    # Jobs breakdown
    job_rows = await db.execute(
        select(Job.status, func.count(Job.id)).where(Job.deleted_at.is_(None)).group_by(Job.status)
    )
    job_counts: dict[str, int] = {str(status): int(count) for status, count in job_rows.all()}
    total_views_raw = await db.scalar(select(func.coalesce(func.sum(JobDailyStat.views_count), 0)))

    jobs_summary = JobAnalyticsSummary(
        total=sum(job_counts.values()),
        published=job_counts.get(JobStatus.PUBLISHED.value, 0),
        scheduled=job_counts.get(JobStatus.SCHEDULED.value, 0),
        expired=job_counts.get(JobStatus.EXPIRED.value, 0),
        total_views=int(total_views_raw or 0),
    )

    # Applications breakdown
    app_rows = await db.execute(
        select(JobApplication.status, func.count(JobApplication.id)).group_by(JobApplication.status)
    )
    raw_app_counts: dict[str, int] = {str(status): int(count) for status, count in app_rows.all()}
    by_status = {status: raw_app_counts.get(status, 0) for status in ALL_APPLICATION_STATUSES}
    seven_days_ago = datetime.now(UTC) - timedelta(days=7)
    recent_apps = await db.scalar(
        select(func.count(JobApplication.id)).where(JobApplication.created_at >= seven_days_ago)
    )

    applications_summary = ApplicationAnalyticsSummary(
        total=sum(by_status.values()),
        last_7_days=int(recent_apps or 0),
        by_status=by_status,
    )

    # Candidates & CVs
    total_profiles = await db.scalar(select(func.count(CandidateProfile.user_id)))
    verified_cvs = await db.scalar(
        select(func.count(CandidateCV.id)).where(CandidateCV.deleted_at.is_(None))
    )
    latest_consent_sq = (
        select(
            ConsentRecord.user_id,
            ConsentRecord.granted,
            func.row_number()
            .over(
                partition_by=ConsentRecord.user_id,
                order_by=ConsentRecord.created_at.desc(),
            )
            .label("rn"),
        )
        .where(ConsentRecord.consent_type == "RECRUITMENT_OUTREACH")
        .subquery()
    )
    outreach_consented = await db.scalar(
        select(func.count(latest_consent_sq.c.user_id)).where(
            latest_consent_sq.c.rn == 1,
            latest_consent_sq.c.granted.is_(True),
        )
    )

    candidates_summary = CandidateAnalyticsSummary(
        total_profiles=int(total_profiles or 0),
        verified_cvs=int(verified_cvs or 0),
        outreach_consented=int(outreach_consented or 0),
    )

    # Courses & Enrollments
    published_courses = await db.scalar(
        select(func.count(Course.id)).where(
            Course.is_published.is_(True),
            Course.deleted_at.is_(None),
        )
    )
    enrollment_rows = await db.execute(
        select(Enrollment.status, func.count(Enrollment.id)).group_by(Enrollment.status)
    )
    enrollment_counts: dict[str, int] = {
        str(status): int(count) for status, count in enrollment_rows.all()
    }

    courses_summary = CourseAnalyticsSummary(
        published_courses=int(published_courses or 0),
        total_enrollments=sum(enrollment_counts.values()),
        active_enrollments=enrollment_counts.get("ACTIVE", 0),
    )

    # Commerce
    order_rows = await db.execute(select(Order.status, func.count(Order.id)).group_by(Order.status))
    order_counts: dict[str, int] = {str(status): int(count) for status, count in order_rows.all()}
    pending_manual = await db.scalar(
        select(func.count(Order.id)).where(
            Order.provider == "MANUAL_BANK",
            Order.status == "PENDING",
        )
    )
    paid_revenue = await db.scalar(
        select(func.coalesce(func.sum(Order.amount_npr), Decimal("0.00"))).where(
            Order.status == "PAID"
        )
    )

    commerce_summary = CommerceAnalyticsSummary(
        paid_orders=order_counts.get("PAID", 0),
        pending_manual_orders=int(pending_manual or 0),
        refunded_orders=order_counts.get("REFUNDED", 0),
        total_revenue_npr=Decimal(paid_revenue or Decimal("0.00")),
    )

    return AdminAnalyticsSummaryResponse(
        jobs=jobs_summary,
        applications=applications_summary,
        candidates=candidates_summary,
        courses=courses_summary,
        commerce=commerce_summary,
    )
