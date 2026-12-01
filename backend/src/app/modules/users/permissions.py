from enum import StrEnum


class UserRole(StrEnum):
    """Canonical platform user roles."""

    USER = "USER"
    ADMIN = "ADMIN"
    SUPER_ADMIN = "SUPER_ADMIN"


class Permission(StrEnum):
    """Granular permissions assignable to internal ADMIN staff."""

    JOBS_WRITE = "jobs:write"
    APPLICATIONS_READ = "applications:read"
    CANDIDATES_VIEW_CV = "candidates:view_cv"
    COURSES_WRITE = "courses:write"
    ORDERS_MANAGE = "orders:manage"
    AUDIT_READ = "audit:read"


ALL_PERMISSIONS: frozenset[str] = frozenset(p.value for p in Permission)
