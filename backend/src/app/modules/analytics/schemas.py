from decimal import Decimal

from pydantic import BaseModel


class JobAnalyticsSummary(BaseModel):
    total: int
    published: int
    scheduled: int
    expired: int
    total_views: int


class ApplicationAnalyticsSummary(BaseModel):
    total: int
    last_7_days: int
    by_status: dict[str, int]


class CandidateAnalyticsSummary(BaseModel):
    total_profiles: int
    verified_cvs: int
    outreach_consented: int


class CourseAnalyticsSummary(BaseModel):
    published_courses: int
    total_enrollments: int
    active_enrollments: int


class CommerceAnalyticsSummary(BaseModel):
    paid_orders: int
    pending_manual_orders: int
    refunded_orders: int
    total_revenue_npr: Decimal


class AdminAnalyticsSummaryResponse(BaseModel):
    jobs: JobAnalyticsSummary
    applications: ApplicationAnalyticsSummary
    candidates: CandidateAnalyticsSummary
    courses: CourseAnalyticsSummary
    commerce: CommerceAnalyticsSummary
