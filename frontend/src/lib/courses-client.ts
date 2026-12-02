import { apiFetch } from "@/lib/api-client";
import { authFetch } from "@/lib/auth-client";
import type {
  CourseDetail,
  CourseLessonContent,
  CourseSummary,
  EnrollmentItem,
  LearningCourseData,
  LessonProgressResponse,
  OrderInitiationResponse,
  OrderItem,
  PaginatedResponse,
  PaymentProvider,
  PaymentVerifyResponse,
  PresignedDownloadResponse,
} from "@/types/portal";

export interface CourseSearchParams {
  q?: string;
  pricing?: "all" | "free" | "paid";
  category?: string;
  level?: string;
  page?: number;
  page_size?: number;
}

export function fetchPublicCourses(
  params: CourseSearchParams = {},
  options: { signal?: AbortSignal } = {}
): Promise<PaginatedResponse<CourseSummary>> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.pricing && params.pricing !== "all") {
    qs.set("is_free", params.pricing === "free" ? "true" : "false");
  }
  if (params.category) qs.set("category", params.category);
  if (params.level) qs.set("level", params.level);
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  const query = qs.toString();
  return apiFetch<PaginatedResponse<CourseSummary>>(
    `/api/v1/courses${query ? `?${query}` : ""}`,
    { signal: options.signal }
  );
}

export function fetchPublicCourseBySlug(slug: string): Promise<CourseDetail> {
  return apiFetch<CourseDetail>(`/api/v1/courses/${encodeURIComponent(slug)}`);
}

export function fetchPreviewLessonContent(
  slug: string,
  lessonId: string
): Promise<CourseLessonContent> {
  return apiFetch<CourseLessonContent>(
    `/api/v1/courses/${encodeURIComponent(slug)}/lessons/${lessonId}`
  );
}

export function fetchEnrolledLessonContent(
  slug: string,
  lessonId: string
): Promise<CourseLessonContent> {
  return authFetch<CourseLessonContent>(
    `/api/v1/courses/${encodeURIComponent(slug)}/lessons/${lessonId}`
  );
}

export function fetchCourseResourceDownloadUrl(
  courseId: string,
  resourceId: string
): Promise<PresignedDownloadResponse> {
  return authFetch<PresignedDownloadResponse>(
    `/api/v1/courses/${courseId}/resources/${resourceId}/download-url`
  );
}

export function enrollInFreeCourse(courseId: string): Promise<EnrollmentItem> {
  return authFetch<EnrollmentItem>(`/api/v1/courses/${courseId}/enroll`, {
    method: "POST",
  });
}

export function fetchMyEnrollments(): Promise<EnrollmentItem[]> {
  return authFetch<EnrollmentItem[]>("/api/v1/enrollments/me");
}

export function fetchLearningCourse(slug: string): Promise<LearningCourseData> {
  return authFetch<LearningCourseData>(
    `/api/v1/enrollments/me/courses/${encodeURIComponent(slug)}`
  );
}

export function markLessonComplete(
  courseId: string,
  lessonId: string
): Promise<LessonProgressResponse> {
  return authFetch<LessonProgressResponse>(
    `/api/v1/enrollments/me/courses/${courseId}/lessons/${lessonId}/complete`,
    { method: "POST" }
  );
}

export function unmarkLessonComplete(
  courseId: string,
  lessonId: string
): Promise<LessonProgressResponse> {
  return authFetch<LessonProgressResponse>(
    `/api/v1/enrollments/me/courses/${courseId}/lessons/${lessonId}/complete`,
    { method: "DELETE" }
  );
}

export function fetchMyOrders(): Promise<OrderItem[]> {
  return authFetch<OrderItem[]>("/api/v1/orders/me");
}

export function createOrder(payload: {
  course_id: string;
  provider: PaymentProvider;
  manual_reference?: string;
  manual_note?: string;
}): Promise<OrderInitiationResponse> {
  return authFetch<OrderInitiationResponse>("/api/v1/orders", {
    method: "POST",
    body: payload,
  });
}

export function submitManualProof(
  orderId: string,
  payload: { manual_reference: string; manual_note?: string }
): Promise<OrderItem> {
  return authFetch<OrderItem>(`/api/v1/orders/${orderId}/manual-proof`, {
    method: "POST",
    body: payload,
  });
}

export function verifyPaymentCallback(
  provider: string,
  payload: {
    order_id?: string | null;
    data?: string | null;
    pidx?: string | null;
    raw_params?: Record<string, unknown>;
  }
): Promise<PaymentVerifyResponse> {
  return authFetch<PaymentVerifyResponse>(
    `/api/v1/payments/${encodeURIComponent(provider)}/verify`,
    {
      method: "POST",
      body: payload,
    }
  );
}
