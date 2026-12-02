import type {
  ApplicationStatus,
  JobStatus,
  OrderStatus,
} from "@/types/portal";

export type SemanticTone = "warning" | "success" | "danger" | "neutral";

export interface StatusMeta {
  label: string;
  tone: SemanticTone;
}

const APPLICATION_STATUS_META: Record<ApplicationStatus, StatusMeta> = {
  SUBMITTED: { label: "Applied", tone: "warning" },
  UNDER_REVIEW: { label: "Under Review", tone: "warning" },
  SHORTLISTED: { label: "Shortlisted", tone: "success" },
  INTERVIEW: { label: "Interview", tone: "success" },
  OFFERED: { label: "Offered", tone: "success" },
  HIRED: { label: "Hired", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
  WITHDRAWN: { label: "Withdrawn", tone: "danger" },
};

const JOB_STATUS_META: Record<JobStatus, StatusMeta> = {
  DRAFT: { label: "Draft", tone: "warning" },
  SCHEDULED: { label: "Scheduled", tone: "warning" },
  PUBLISHED: { label: "Published", tone: "success" },
  EXPIRED: { label: "Expired", tone: "danger" },
  ARCHIVED: { label: "Archived", tone: "neutral" },
};

const ORDER_STATUS_META: Record<OrderStatus, StatusMeta> = {
  PENDING: { label: "Pending", tone: "warning" },
  PAID: { label: "Paid", tone: "success" },
  FAILED: { label: "Failed", tone: "danger" },
  REFUNDED: { label: "Refunded", tone: "danger" },
  CANCELLED: { label: "Cancelled", tone: "danger" },
};

export function getApplicationStatusMeta(status: ApplicationStatus): StatusMeta {
  return APPLICATION_STATUS_META[status] ?? { label: status, tone: "neutral" };
}

export function getJobStatusMeta(status: JobStatus): StatusMeta {
  return JOB_STATUS_META[status] ?? { label: status, tone: "neutral" };
}

export function getOrderStatusMeta(status: OrderStatus): StatusMeta {
  return ORDER_STATUS_META[status] ?? { label: status, tone: "neutral" };
}

export function formatRelativeTime(isoDate: string): string {
  const date = new Date(isoDate);
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function hoursUntil(isoDate: string | null | undefined): number | null {
  if (!isoDate) return null;
  const target = new Date(isoDate).getTime();
  if (Number.isNaN(target)) return null;
  return (target - Date.now()) / 3_600_000;
}
