"use client";

import { useQuery } from "@tanstack/react-query";
import { GraduationCapIcon } from "lucide-react";
import { AdminNav } from "@/components/admin/admin-nav";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { fetchAdminCourses } from "@/lib/admin-client";
import { isServiceUnavailableError } from "@/lib/jobs-client";

function AdminCoursesContent() {
  const { isAuthenticated } = useAuth();
  const coursesQuery = useQuery({
    queryKey: ["admin-courses"],
    queryFn: () => fetchAdminCourses(),
    enabled: isAuthenticated,
    retry: false,
  });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader
        title="Manage Courses"
        description="Build curriculum modules, lessons, and downloadable resources."
      />
      <AdminNav />

      {coursesQuery.isLoading ? (
        <CardListSkeleton count={3} />
      ) : coursesQuery.isError ? (
        isServiceUnavailableError(coursesQuery.error) ? (
          <EmptyState
            icon={GraduationCapIcon}
            title="Admin courses API is not available yet"
            description="Course management will become active once /api/v1/admin/courses is enabled on the backend."
            action={
              <Button variant="outline" onClick={() => coursesQuery.refetch()}>
                Retry
              </Button>
            }
          />
        ) : (
          <ErrorBanner
            message="Failed to load admin courses."
            onRetry={() => coursesQuery.refetch()}
          />
        )
      ) : (coursesQuery.data?.items ?? []).length === 0 ? (
        <EmptyState
          icon={GraduationCapIcon}
          title="No courses created yet"
          description="Courses will appear here once created."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {coursesQuery.data?.items.map((course) => (
            <div
              key={course.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-4 text-sm"
            >
              <div>
                <p className="font-medium">{course.title}</p>
                <p className="text-xs text-muted-foreground">
                  {course.lessons_count} lessons ·{" "}
                  {course.is_free
                    ? "Free"
                    : `NPR ${course.price_npr.toLocaleString()}`}
                </p>
              </div>
              <StatusBadge
                label={course.is_published ? "Published" : "Draft"}
                tone={course.is_published ? "success" : "neutral"}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminCoursesPage() {
  return (
    <RequireAuth requireAdmin requirePermission="courses:write">
      <AdminCoursesContent />
    </RequireAuth>
  );
}
