import { authFetch } from "@/lib/auth-client";
import type {
  AdminApplication,
  AdminApplicationDetail,
  AdminCandidateDetail,
  AdminCandidateSummary,
  AdminCompany,
  AdminCourseDetail,
  AdminJobDetail,
  ApplicationStatus,
  CourseSummary,
  CourseUploadIntentResponse,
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
  page = 1,
  q?: string
): Promise<PaginatedResponse<CourseSummary>> {
  const qs = new URLSearchParams({ page: String(page) });
  if (q) qs.set("q", q);
  return authFetch<PaginatedResponse<CourseSummary>>(
    `/api/v1/admin/courses?${qs.toString()}`
  );
}

export function fetchAdminCourseDetail(
  courseId: string
): Promise<AdminCourseDetail> {
  return authFetch<AdminCourseDetail>(`/api/v1/admin/courses/${courseId}`);
}

export interface AdminCoursePayload {
  title: string;
  slug?: string;
  subtitle?: string | null;
  category?: string | null;
  level?: "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | null;
  instructor_name: string;
  instructor_bio?: string | null;
  description_html: string;
  is_free: boolean;
  price_npr: number;
}

export function createAdminCourse(
  payload: AdminCoursePayload
): Promise<AdminCourseDetail> {
  return authFetch<AdminCourseDetail>("/api/v1/admin/courses", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAdminCourse(
  courseId: string,
  payload: Partial<AdminCoursePayload> & { is_published?: boolean }
): Promise<AdminCourseDetail> {
  return authFetch<AdminCourseDetail>(`/api/v1/admin/courses/${courseId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteAdminCourse(courseId: string): Promise<void> {
  return authFetch<void>(`/api/v1/admin/courses/${courseId}`, {
    method: "DELETE",
  });
}

export function createCourseThumbnailUploadUrl(
  courseId: string,
  payload: {
    filename: string;
    content_type: "image/png" | "image/jpeg" | "image/webp";
    size_bytes: number;
  }
): Promise<CourseUploadIntentResponse> {
  return authFetch<CourseUploadIntentResponse>(
    `/api/v1/admin/courses/${courseId}/thumbnail/upload-url`,
    { method: "POST", body: JSON.stringify(payload) }
  );
}

export function confirmCourseThumbnailUpload(
  courseId: string,
  fileId: string
): Promise<AdminCourseDetail> {
  return authFetch<AdminCourseDetail>(
    `/api/v1/admin/courses/${courseId}/thumbnail/confirm`,
    { method: "POST", body: JSON.stringify({ file_id: fileId }) }
  );
}

export function createCourseModule(
  courseId: string,
  payload: { title: string; description?: string | null; sort_order?: number }
): Promise<AdminCourseDetail> {
  return authFetch<AdminCourseDetail>(
    `/api/v1/admin/courses/${courseId}/modules`,
    { method: "POST", body: JSON.stringify(payload) }
  );
}

export function updateCourseModule(
  courseId: string,
  moduleId: string,
  payload: { title?: string; description?: string | null; sort_order?: number }
): Promise<AdminCourseDetail> {
  return authFetch<AdminCourseDetail>(
    `/api/v1/admin/courses/${courseId}/modules/${moduleId}`,
    { method: "PATCH", body: JSON.stringify(payload) }
  );
}

export function deleteCourseModule(
  courseId: string,
  moduleId: string
): Promise<AdminCourseDetail> {
  return authFetch<AdminCourseDetail>(
    `/api/v1/admin/courses/${courseId}/modules/${moduleId}`,
    { method: "DELETE" }
  );
}

export interface AdminLessonPayload {
  title: string;
  content_type?: "TEXT" | "VIDEO";
  content_html: string;
  duration_minutes?: number | null;
  is_preview?: boolean;
  sort_order?: number;
}

export function createCourseLesson(
  courseId: string,
  moduleId: string,
  payload: AdminLessonPayload
): Promise<AdminCourseDetail> {
  return authFetch<AdminCourseDetail>(
    `/api/v1/admin/courses/${courseId}/modules/${moduleId}/lessons`,
    { method: "POST", body: JSON.stringify(payload) }
  );
}

export function updateCourseLesson(
  courseId: string,
  lessonId: string,
  payload: Partial<AdminLessonPayload>
): Promise<AdminCourseDetail> {
  return authFetch<AdminCourseDetail>(
    `/api/v1/admin/courses/${courseId}/lessons/${lessonId}`,
    { method: "PATCH", body: JSON.stringify(payload) }
  );
}

export function deleteCourseLesson(
  courseId: string,
  lessonId: string
): Promise<AdminCourseDetail> {
  return authFetch<AdminCourseDetail>(
    `/api/v1/admin/courses/${courseId}/lessons/${lessonId}`,
    { method: "DELETE" }
  );
}

export function createCourseResourceUploadUrl(
  courseId: string,
  lessonId: string,
  payload: { filename: string; content_type: "application/pdf"; size_bytes: number }
): Promise<CourseUploadIntentResponse> {
  return authFetch<CourseUploadIntentResponse>(
    `/api/v1/admin/courses/${courseId}/lessons/${lessonId}/resources/upload-url`,
    { method: "POST", body: JSON.stringify(payload) }
  );
}

export function confirmCourseResourceUpload(
  courseId: string,
  lessonId: string,
  payload: { file_id: string; title: string; sort_order?: number }
): Promise<AdminCourseDetail> {
  return authFetch<AdminCourseDetail>(
    `/api/v1/admin/courses/${courseId}/lessons/${lessonId}/resources/confirm`,
    { method: "POST", body: JSON.stringify(payload) }
  );
}

export function deleteCourseResource(
  courseId: string,
  resourceId: string
): Promise<AdminCourseDetail> {
  return authFetch<AdminCourseDetail>(
    `/api/v1/admin/courses/${courseId}/resources/${resourceId}`,
    { method: "DELETE" }
  );
}

export function fetchAdminOrders(params?: {
  page?: number;
  status?: string;
  provider?: string;
  q?: string;
}): Promise<PaginatedResponse<OrderItem>> {
  const qs = new URLSearchParams();
  qs.set("page", String(params?.page ?? 1));
  if (params?.status) qs.set("status", params.status);
  if (params?.provider) qs.set("provider", params.provider);
  if (params?.q) qs.set("q", params.q);
  return authFetch<PaginatedResponse<OrderItem>>(
    `/api/v1/admin/orders?${qs.toString()}`
  );
}

export function verifyAdminManualOrder(
  orderId: string,
  note?: string
): Promise<OrderItem> {
  return authFetch<OrderItem>(`/api/v1/admin/orders/${orderId}/verify-manual`, {
    method: "POST",
    body: JSON.stringify({ note: note || null }),
  });
}

export function rejectAdminManualOrder(
  orderId: string,
  reason?: string
): Promise<OrderItem> {
  return authFetch<OrderItem>(`/api/v1/admin/orders/${orderId}/reject-manual`, {
    method: "POST",
    body: JSON.stringify({ reason: reason || null }),
  });
}

export function refundAdminOrder(
  orderId: string,
  reason: string
): Promise<OrderItem> {
  return authFetch<OrderItem>(`/api/v1/admin/orders/${orderId}/refund`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export interface AdminAnalyticsSummary {
  jobs: {
    total: number;
    published: number;
    scheduled: number;
    expired: number;
    total_views: number;
  };
  applications: {
    total: number;
    last_7_days: number;
    by_status: Record<string, number>;
  };
  candidates: {
    total_profiles: number;
    verified_cvs: number;
    outreach_consented: number;
  };
  courses: {
    published_courses: number;
    total_enrollments: number;
    active_enrollments: number;
  };
  commerce: {
    paid_orders: number;
    pending_manual_orders: number;
    refunded_orders: number;
    total_revenue_npr: string;
  };
}

export function fetchAdminAnalyticsSummary(): Promise<AdminAnalyticsSummary> {
  return authFetch<AdminAnalyticsSummary>("/api/v1/admin/analytics/summary");
}
