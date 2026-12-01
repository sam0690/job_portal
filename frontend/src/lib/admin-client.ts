import { authFetch } from "@/lib/auth-client";
import type {
  AdminApplication,
  AdminApplicationDetail,
  AdminCandidateDetail,
  AdminCandidateSummary,
  AdminCompany,
  AdminJobDetail,
  ApplicationStatus,
  CourseSummary,
  ExperienceLevel,
  JobStatus,
  JobType,
  OrderItem,
  PaginatedResponse,
  PresignedDownloadResponse,
  WorkMode,
} from "@/types/portal";

export interface CompanyUpsertPayload {
  name: string;
  industry?: string | null;
  website_url?: string | null;
  location?: string | null;
  description?: string | null;
}

export interface CompanyLogoUploadIntent {
  file_id: string;
  upload_url: string;
  storage_key: string;
  expires_in_seconds: number;
}

export interface JobUpsertPayload {
  title: string;
  company_id: string;
  category_id?: string | null;
  description_html: string;
  requirements_html?: string | null;
  responsibilities_html?: string | null;
  location?: string | null;
  work_mode: WorkMode;
  job_type: JobType;
  experience_level: ExperienceLevel;
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string;
  is_salary_visible?: boolean;
  is_featured?: boolean;
  skill_ids?: string[];
  status?: "DRAFT" | "SCHEDULED" | "PUBLISHED";
  published_at?: string | null;
  expires_at?: string | null;
}

export function fetchAdminCompanies(
  page = 1,
  q?: string
): Promise<PaginatedResponse<AdminCompany>> {
  const qs = new URLSearchParams({ page: String(page), page_size: "50" });
  if (q) qs.set("q", q);
  return authFetch<PaginatedResponse<AdminCompany>>(
    `/api/v1/admin/companies?${qs.toString()}`
  );
}

export function createAdminCompany(
  payload: CompanyUpsertPayload
): Promise<AdminCompany> {
  return authFetch<AdminCompany>("/api/v1/admin/companies", {
    method: "POST",
    body: payload,
  });
}

export function updateAdminCompany(
  companyId: string,
  payload: Partial<CompanyUpsertPayload>
): Promise<AdminCompany> {
  return authFetch<AdminCompany>(`/api/v1/admin/companies/${companyId}`, {
    method: "PATCH",
    body: payload,
  });
}

export function deleteAdminCompany(companyId: string): Promise<void> {
  return authFetch<void>(`/api/v1/admin/companies/${companyId}`, {
    method: "DELETE",
  });
}

export function requestCompanyLogoUploadUrl(
  companyId: string,
  payload: { filename: string; content_type: string; size_bytes: number }
): Promise<CompanyLogoUploadIntent> {
  return authFetch<CompanyLogoUploadIntent>(
    `/api/v1/admin/companies/${companyId}/logo/upload-url`,
    { method: "POST", body: payload }
  );
}

export function confirmCompanyLogoUpload(
  companyId: string,
  fileId: string
): Promise<AdminCompany> {
  return authFetch<AdminCompany>(
    `/api/v1/admin/companies/${companyId}/logo/${fileId}/confirm`,
    { method: "POST" }
  );
}

export function fetchAdminJobs(
  page = 1,
  status?: string
): Promise<PaginatedResponse<AdminJobDetail>> {
  const qs = new URLSearchParams({ page: String(page), page_size: "25" });
  if (status) qs.set("status", status);
  return authFetch<PaginatedResponse<AdminJobDetail>>(
    `/api/v1/admin/jobs?${qs.toString()}`
  );
}

export function createAdminJob(
  payload: JobUpsertPayload
): Promise<AdminJobDetail> {
  return authFetch<AdminJobDetail>("/api/v1/admin/jobs", {
    method: "POST",
    body: payload,
  });
}

export function updateAdminJob(
  jobId: string,
  payload: Partial<JobUpsertPayload>
): Promise<AdminJobDetail> {
  return authFetch<AdminJobDetail>(`/api/v1/admin/jobs/${jobId}`, {
    method: "PATCH",
    body: payload,
  });
}

export function transitionAdminJob(
  jobId: string,
  payload: {
    status: JobStatus;
    published_at?: string | null;
    expires_at?: string | null;
  }
): Promise<AdminJobDetail> {
  return authFetch<AdminJobDetail>(`/api/v1/admin/jobs/${jobId}/transition`, {
    method: "POST",
    body: payload,
  });
}

export function deleteAdminJob(jobId: string): Promise<void> {
  return authFetch<void>(`/api/v1/admin/jobs/${jobId}`, {
    method: "DELETE",
  });
}

export function fetchAdminApplications(params?: {
  page?: number;
  job_id?: string;
  status?: string;
  q?: string;
}): Promise<PaginatedResponse<AdminApplication>> {
  const qs = new URLSearchParams({
    page: String(params?.page ?? 1),
    page_size: "25",
  });
  if (params?.job_id) qs.set("job_id", params.job_id);
  if (params?.status) qs.set("status", params.status);
  if (params?.q) qs.set("q", params.q);
  return authFetch<PaginatedResponse<AdminApplication>>(
    `/api/v1/admin/applications?${qs.toString()}`
  );
}

export function fetchAdminApplicationDetail(
  applicationId: string
): Promise<AdminApplicationDetail> {
  return authFetch<AdminApplicationDetail>(
    `/api/v1/admin/applications/${applicationId}`
  );
}

export function updateAdminApplicationStatus(
  applicationId: string,
  payload: {
    status: ApplicationStatus;
    note?: string | null;
    internal_notes?: string | null;
  }
): Promise<AdminApplicationDetail> {
  return authFetch<AdminApplicationDetail>(
    `/api/v1/admin/applications/${applicationId}/status`,
    { method: "PATCH", body: payload }
  );
}

export function updateAdminApplicationNotes(
  applicationId: string,
  internal_notes: string | null
): Promise<AdminApplicationDetail> {
  return authFetch<AdminApplicationDetail>(
    `/api/v1/admin/applications/${applicationId}/notes`,
    { method: "PATCH", body: { internal_notes } }
  );
}

export function getAdminApplicationCvDownloadUrl(
  applicationId: string
): Promise<PresignedDownloadResponse> {
  return authFetch<PresignedDownloadResponse>(
    `/api/v1/admin/applications/${applicationId}/cv/download-url`
  );
}

export function fetchAdminCandidates(params?: {
  page?: number;
  q?: string;
  skill?: string;
  is_open_to_work?: boolean;
  min_years_exp?: number;
}): Promise<PaginatedResponse<AdminCandidateSummary>> {
  const qs = new URLSearchParams({
    page: String(params?.page ?? 1),
    page_size: "25",
  });
  if (params?.q) qs.set("q", params.q);
  if (params?.skill) qs.set("skill", params.skill);
  if (params?.is_open_to_work !== undefined) {
    qs.set("is_open_to_work", String(params.is_open_to_work));
  }
  if (params?.min_years_exp !== undefined) {
    qs.set("min_years_exp", String(params.min_years_exp));
  }
  return authFetch<PaginatedResponse<AdminCandidateSummary>>(
    `/api/v1/admin/candidates?${qs.toString()}`
  );
}

export function fetchAdminCandidateDetail(
  candidateId: string
): Promise<AdminCandidateDetail> {
  return authFetch<AdminCandidateDetail>(
    `/api/v1/admin/candidates/${candidateId}`
  );
}

export function getAdminCandidateCvDownloadUrl(
  candidateId: string,
  cvId: string
): Promise<PresignedDownloadResponse> {
  return authFetch<PresignedDownloadResponse>(
    `/api/v1/admin/candidates/${candidateId}/cvs/${cvId}/download-url`
  );
}

export function fetchAdminCourses(
  page = 1
): Promise<PaginatedResponse<CourseSummary>> {
  return authFetch<PaginatedResponse<CourseSummary>>(
    `/api/v1/admin/courses?page=${page}`
  );
}

export function fetchAdminOrders(
  page = 1
): Promise<PaginatedResponse<OrderItem>> {
  return authFetch<PaginatedResponse<OrderItem>>(
    `/api/v1/admin/orders?page=${page}`
  );
}
