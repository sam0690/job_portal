"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { hoursUntil } from "@/features/shared/lib/status-semantics";
import {
  fetchMyConsents,
  fetchMyCVs,
  fetchMyProfile,
} from "@/lib/candidate-client";
import { fetchMyEnrollments, fetchPublicCourses } from "@/lib/courses-client";
import { fetchMyApplications, fetchSavedJobs } from "@/lib/jobs-client";
import type { CandidateCV } from "@/types/candidate";
import type { EnrollmentItem, JobApplication, JobSummary } from "@/types/portal";

export type CandidatePipelineFilter = "all" | "active_apps" | "shortlisted";

export function useCandidateProfileSuspense() {
  return useSuspenseQuery({
    queryKey: ["candidate-profile"],
    queryFn: () => fetchMyProfile(),
  });
}

export function useCandidateCVsSuspense() {
  return useSuspenseQuery({
    queryKey: ["candidate-cvs"],
    queryFn: () => fetchMyCVs(),
  });
}

export function useCandidateApplicationsSuspense() {
  return useSuspenseQuery({
    queryKey: ["candidate-applications", "dashboard"],
    queryFn: () => fetchMyApplications(1),
  });
}

export function useSavedJobsSuspense() {
  return useSuspenseQuery({
    queryKey: ["saved-jobs", "dashboard"],
    queryFn: () => fetchSavedJobs(1),
  });
}

export function useMyEnrollmentsSuspense() {
  return useSuspenseQuery({
    queryKey: ["my-enrollments"],
    queryFn: () => fetchMyEnrollments(),
  });
}

export function useRecommendedCoursesSuspense() {
  return useSuspenseQuery({
    queryKey: ["public-courses", "recommendations"],
    queryFn: () => fetchPublicCourses({ page: 1, page_size: 2 }),
  });
}

export function useCandidateConsentsSuspense() {
  return useSuspenseQuery({
    queryKey: ["candidate-consents"],
    queryFn: () => fetchMyConsents(),
  });
}

export function getVerifiedCvs(cvs: CandidateCV[]): CandidateCV[] {
  return cvs.filter((cv) => cv.upload_status === "VERIFIED");
}

export function getExpiringSoonJobs(jobs: JobSummary[]): JobSummary[] {
  return jobs.filter((job) => {
    const hrs = hoursUntil(job.expires_at);
    return hrs !== null && hrs > 0 && hrs <= 48;
  });
}

export function isShortlistedOrInterview(app: JobApplication): boolean {
  return (
    app.status === "SHORTLISTED" ||
    app.status === "INTERVIEW" ||
    app.status === "OFFERED"
  );
}

export function isActiveApplication(app: JobApplication): boolean {
  return (
    app.status !== "REJECTED" &&
    app.status !== "WITHDRAWN" &&
    app.status !== "HIRED"
  );
}

export function getActiveEnrollments(
  enrollments: EnrollmentItem[]
): EnrollmentItem[] {
  return enrollments.filter(
    (e) => e.status === "ACTIVE" && e.progress_percent < 100
  );
}
