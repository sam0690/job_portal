"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { GraduationCapIcon } from "lucide-react";
import { RequireAuth } from "@/components/auth/require-auth";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { fetchMyEnrollments } from "@/lib/courses-client";
import { isServiceUnavailableError } from "@/lib/jobs-client";

function MyCoursesContent() {
  const { isAuthenticated } = useAuth();

  const enrollmentsQuery = useQuery({
    queryKey: ["my-enrollments"],
    queryFn: () => fetchMyEnrollments(),
    enabled: isAuthenticated,
    retry: false,
  });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader
        title="My Courses"
        description="Continue your enrolled courses and track lesson completion."
      />
      <DashboardNav />

      {enrollmentsQuery.isLoading ? (
        <CardListSkeleton count={3} />
      ) : enrollmentsQuery.isError ? (
        isServiceUnavailableError(enrollmentsQuery.error) ? (
          <EmptyState
            icon={GraduationCapIcon}
            title="Course enrollments service is not available yet"
            description="Your enrolled courses and lesson progress will appear here once the enrollments API (/api/v1/enrollments/me) is enabled."
            action={
              <Button asChild variant="outline">
                <Link href="/courses">Browse Catalog</Link>
              </Button>
            }
          />
        ) : (
          <ErrorBanner
            message="Failed to load your enrollments."
            onRetry={() => enrollmentsQuery.refetch()}
          />
        )
      ) : (enrollmentsQuery.data ?? []).length === 0 ? (
        <EmptyState
          icon={GraduationCapIcon}
          title="No enrolled courses yet"
          description="Explore our technical courses to build job-ready skills."
          action={
            <Button asChild>
              <Link href="/courses">Explore Courses</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {enrollmentsQuery.data?.map((item) => (
            <div
              key={item.id}
              className="flex flex-col justify-between gap-3 rounded-lg border bg-card p-5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Link
                    href={`/dashboard/courses/${item.course_slug}/learn`}
                    className="font-semibold hover:text-primary"
                  >
                    {item.course_title}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    By {item.instructor_name} · {item.lessons_count} lessons
                  </p>
                </div>
                <StatusBadge
                  label={item.status}
                  tone={item.status === "ACTIVE" ? "success" : "danger"}
                />
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Progress</span>
                  <span>{item.progress_percent}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${item.progress_percent}%` }}
                  />
                </div>
              </div>
              {item.status === "ACTIVE" ? (
                <div className="flex justify-end pt-1">
                  <Button asChild size="sm">
                    <Link href={`/dashboard/courses/${item.course_slug}/learn`}>
                      {item.progress_percent > 0 ? "Continue Learning" : "Start Learning"}
                    </Link>
                  </Button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function MyCoursesPage() {
  return (
    <RequireAuth>
      <MyCoursesContent />
    </RequireAuth>
  );
}
