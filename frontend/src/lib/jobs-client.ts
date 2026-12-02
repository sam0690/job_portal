import { ApiError, apiFetch } from "@/lib/api-client";
import { authFetch } from "@/lib/auth-client";
import type {
  CandidateApplicationDetail,
  CompanyPublicDetail,
  JobApplication,
  JobCategory,
  JobDetail,
  JobSummary,
  PaginatedResponse,
} from "@/types/portal";

export function isServiceUnavailableError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return (
      error.status === 404 ||
      error.status === 501 ||
      error.status === 503
    );
  }
  return error instanceof TypeError;
}

export interface JobSearchParams {
  q?: string;
  location?: string;
  work_mode?: string;
  job_type?: string;
  experience_level?: string;
  category?: string;
  page?: number;
  page_size?: number;
}

export function fetchPublicJobs(
  params: JobSearchParams = {},
  options: { signal?: AbortSignal } = {}
): Promise<PaginatedResponse<JobSummary>> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.location) qs.set("location", params.location);
  if (params.work_mode) qs.set("work_mode", params.work_mode);
  if (params.job_type) qs.set("job_type", params.job_type);
  if (params.experience_level) qs.set("experience_level", params.experience_level);
  if (params.category) qs.set("category", params.category);
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  const query = qs.toString();
  return apiFetch<PaginatedResponse<JobSummary>>(
    `/api/v1/jobs${query ? `?${query}` : ""}`,
    { signal: options.signal }
  );
}

export function fetchPublicJobBySlug(slug: string): Promise<JobDetail> {
  return apiFetch<JobDetail>(`/api/v1/jobs/${encodeURIComponent(slug)}`);
}

export function fetchPublicCompanyBySlug(
  slug: string
): Promise<CompanyPublicDetail> {
  return apiFetch<CompanyPublicDetail>(
    `/api/v1/companies/${encodeURIComponent(slug)}`
  );
}

export function recordJobView(slug: string): Promise<void> {
  return apiFetch<void>(`/api/v1/jobs/${encodeURIComponent(slug)}/view`, {
    method: "POST",
  });
}

export function fetchJobCategories(): Promise<JobCategory[]> {
  return apiFetch<JobCategory[]>("/api/v1/job-categories");
}

export function fetchSavedJobs(
  page = 1
): Promise<PaginatedResponse<JobSummary>> {
  return authFetch<PaginatedResponse<JobSummary>>(
    `/api/v1/saved-jobs?page=${page}`
  );
}

export function saveJob(jobId: string): Promise<void> {
  return authFetch<void>(`/api/v1/saved-jobs/${jobId}`, { method: "POST" });
}

export function unsaveJob(jobId: string): Promise<void> {
  return authFetch<void>(`/api/v1/saved-jobs/${jobId}`, { method: "DELETE" });
}

export function fetchMyApplications(
  page = 1,
  status?: string
): Promise<PaginatedResponse<JobApplication>> {
  const qs = new URLSearchParams({ page: String(page), page_size: "20" });
  if (status) qs.set("status", status);
  return authFetch<PaginatedResponse<JobApplication>>(
    `/api/v1/applications/me?${qs.toString()}`
  );
}

export function fetchMyApplicationDetail(
  applicationId: string
): Promise<CandidateApplicationDetail> {
  return authFetch<CandidateApplicationDetail>(
    `/api/v1/applications/me/${applicationId}`
  );
}

export function submitJobApplication(payload: {
  job_id: string;
  cv_id: string;
  cover_letter?: string;
}): Promise<JobApplication> {
  return authFetch<JobApplication>("/api/v1/applications", {
    method: "POST",
    body: payload,
  });
}

export function withdrawApplication(
  applicationId: string
): Promise<JobApplication> {
  return authFetch<JobApplication>(
    `/api/v1/applications/me/${applicationId}/withdraw`,
    {
      method: "POST",
    }
  );
}
