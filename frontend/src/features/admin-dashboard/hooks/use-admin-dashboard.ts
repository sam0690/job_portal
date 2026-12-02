"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { hoursUntil } from "@/features/shared/lib/status-semantics";
import {
  fetchAdminAnalyticsSummary,
  fetchAdminApplications,
  fetchAdminCourses,
  fetchAdminJobs,
  fetchAdminOrders,
} from "@/lib/admin-client";
import type { AdminJobDetail, CourseSummary } from "@/types/portal";

export function useAdminAnalyticsSuspense() {
  return useSuspenseQuery({
    queryKey: ["admin-analytics-summary"],
    queryFn: () => fetchAdminAnalyticsSummary(),
  });
}

export function useAdminApplicationsSuspense(status?: string) {
  return useSuspenseQuery({
    queryKey: ["admin-applications", "dashboard", status ?? "ALL"],
    queryFn: () =>
      fetchAdminApplications({
        page: 1,
        status: status || undefined,
      }),
  });
}

export function useAdminJobsSuspense() {
  return useSuspenseQuery({
    queryKey: ["admin-jobs", "dashboard"],
    queryFn: () => fetchAdminJobs(1),
  });
}

export function useAdminCoursesSuspense() {
  return useSuspenseQuery({
    queryKey: ["admin-courses", "dashboard"],
    queryFn: () => fetchAdminCourses(1),
  });
}

export function useAdminPendingOrdersSuspense() {
  return useSuspenseQuery({
    queryKey: ["admin-orders", "dashboard", "PENDING"],
    queryFn: () => fetchAdminOrders({ page: 1, status: "PENDING" }),
  });
}

export function getExpiringSoonAdminJobs(
  jobs: AdminJobDetail[]
): AdminJobDetail[] {
  return jobs.filter((job) => {
    if (job.status !== "PUBLISHED") return false;
    const hrs = hoursUntil(job.expires_at);
    return hrs !== null && hrs > 0 && hrs <= 48;
  });
}

export function getDraftAdminJobs(jobs: AdminJobDetail[]): AdminJobDetail[] {
  return jobs.filter((job) => job.status === "DRAFT");
}

export function getDraftAdminCourses(courses: CourseSummary[]): CourseSummary[] {
  return courses.filter((course) => !course.is_published);
}
