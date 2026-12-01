import { apiFetch } from "@/lib/api-client";
import { authFetch } from "@/lib/auth-client";
import type {
  CourseDetail,
  CourseSummary,
  EnrollmentItem,
  OrderItem,
  PaginatedResponse,
} from "@/types/portal";

export interface CourseSearchParams {
  q?: string;
  pricing?: "all" | "free" | "paid";
  page?: number;
  page_size?: number;
}

export function fetchPublicCourses(
  params: CourseSearchParams = {}
): Promise<PaginatedResponse<CourseSummary>> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.pricing && params.pricing !== "all") {
    qs.set("is_free", params.pricing === "free" ? "true" : "false");
  }
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  const query = qs.toString();
  return apiFetch<PaginatedResponse<CourseSummary>>(
    `/api/v1/courses${query ? `?${query}` : ""}`
  );
}

export function fetchPublicCourseBySlug(slug: string): Promise<CourseDetail> {
  return apiFetch<CourseDetail>(`/api/v1/courses/${encodeURIComponent(slug)}`);
}

export function enrollInFreeCourse(courseId: string): Promise<EnrollmentItem> {
  return authFetch<EnrollmentItem>(`/api/v1/courses/${courseId}/enroll`, {
    method: "POST",
  });
}

export function fetchMyEnrollments(): Promise<EnrollmentItem[]> {
  return authFetch<EnrollmentItem[]>("/api/v1/enrollments/me");
}

export function fetchMyOrders(): Promise<OrderItem[]> {
  return authFetch<OrderItem[]>("/api/v1/orders/me");
}
