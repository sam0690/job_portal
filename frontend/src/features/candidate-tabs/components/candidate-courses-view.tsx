"use client";

import Link from "next/link";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowRightIcon,
  AwardIcon,
  BookOpenIcon,
  GraduationCapIcon,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { CandidateShell } from "@/features/candidate-dashboard/components/candidate-shell";
import { WidgetBoundary } from "@/features/shared/components/widget-boundary";
import { formatRelativeTime } from "@/features/shared/lib/status-semantics";
import { fetchMyEnrollments } from "@/lib/courses-client";

function MyCoursesContent() {
  const enrollmentsQuery = useSuspenseQuery({
    queryKey: ["my-enrollments"],
    queryFn: () => fetchMyEnrollments(),
  });

  const enrollments = enrollmentsQuery.data;

  if (enrollments.length === 0) {
    return (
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
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {enrollments.map((item) => {
        const isCompleted = item.progress_percent >= 100;
        const isRevoked = item.status === "REVOKED";

        return (
          <Card
            key={item.id}
            className="flex flex-col justify-between overflow-hidden border-border bg-card"
          >
            <CardContent className="flex flex-col gap-4 py-4">
              <div className="flex items-start gap-3">
                {item.thumbnail_url ? (
                  <img
                    src={item.thumbnail_url}
                    alt={item.course_title}
                    className="h-14 w-20 shrink-0 rounded-lg border border-border object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-primary">
                    <BookOpenIcon className="size-5" />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/dashboard/courses/${item.course_slug}/learn`}
                      className="line-clamp-1 text-sm font-semibold text-foreground hover:text-primary hover:underline"
                    >
                      {item.course_title}
                    </Link>
                    <StatusBadge
                      label={
                        isRevoked
                          ? "Revoked"
                          : isCompleted
                            ? "Completed"
                            : "Enrolled"
                      }
                      tone={isRevoked ? "danger" : "success"}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {item.instructor_name} · {item.lessons_count} lessons
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">
                    {isCompleted && item.completed_at
                      ? `Completed ${formatRelativeTime(item.completed_at)}`
                      : `Enrolled ${formatRelativeTime(item.enrolled_at)}`}
                  </span>
                  <span className="font-medium text-foreground">
                    {item.progress_percent}%
                  </span>
                </div>
                <Progress value={item.progress_percent} className="h-1.5" />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <AwardIcon className="size-3.5" />
                  {isCompleted ? "Completion unlocked" : "In progress"}
                </span>

                {!isRevoked ? (
                  <Button size="sm" asChild>
                    <Link href={`/dashboard/courses/${item.course_slug}/learn`}>
                      {item.progress_percent > 0
                        ? "Resume Lesson"
                        : "Start Course"}
                      <ArrowRightIcon className="size-3.5" />
                    </Link>
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function CoursesSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} className="h-44 w-full rounded-xl" />
      ))}
    </div>
  );
}

export function CandidateCoursesView() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;

  return (
    <CandidateShell
      title="My Courses"
      description="Continue your enrolled courses, access lesson resources, and track completion."
    >
      <WidgetBoundary
        fallback={<CoursesSkeleton />}
        errorTitle="Unable to load courses"
      >
        <MyCoursesContent />
      </WidgetBoundary>
    </CandidateShell>
  );
}
