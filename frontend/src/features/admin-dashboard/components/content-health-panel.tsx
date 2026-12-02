"use client";

import Link from "next/link";
import { ArrowRightIcon, BriefcaseIcon, GraduationCapIcon } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  getDraftAdminCourses,
  getDraftAdminJobs,
  getExpiringSoonAdminJobs,
  useAdminCoursesSuspense,
  useAdminJobsSuspense,
} from "@/features/admin-dashboard/hooks/use-admin-dashboard";
import { hoursUntil } from "@/features/shared/lib/status-semantics";
import type { AdminJobDetail, CourseSummary } from "@/types/portal";

function ContentHealthCard({
  expiringJobs,
  draftJobs,
  draftCourses,
  canWriteJobs,
  canWriteCourses,
}: {
  expiringJobs: AdminJobDetail[];
  draftJobs: AdminJobDetail[];
  draftCourses: CourseSummary[];
  canWriteJobs: boolean;
  canWriteCourses: boolean;
}) {
  return (
    <Card className="border-border bg-card">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Content Operations</CardTitle>
            <CardDescription>
              Expiring listings and unpublished drafts requiring action.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {canWriteJobs ? (
              <Button variant="outline" size="sm" asChild>
                <Link href="/admin/jobs">
                  Jobs
                  <ArrowRightIcon className="size-3.5" />
                </Link>
              </Button>
            ) : null}
            {canWriteCourses ? (
              <Button variant="outline" size="sm" asChild>
                <Link href="/admin/courses">
                  Courses
                  <ArrowRightIcon className="size-3.5" />
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {expiringJobs.slice(0, 3).map((job) => {
          const hrs = Math.max(1, Math.round(hoursUntil(job.expires_at) ?? 24));
          return (
            <Link
              key={job.id}
              href="/admin/jobs"
              className="flex items-center justify-between gap-3 rounded-lg border border-rose-700/20 bg-rose-50/30 p-3 transition-colors hover:border-rose-700/40 dark:border-rose-800/40 dark:bg-rose-950/15"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <BriefcaseIcon className="size-4 shrink-0 text-rose-700 dark:text-rose-400" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {job.title}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {job.company.name} · {job.applications_count} applications
                  </p>
                </div>
              </div>
              <StatusBadge label={`Expires in ${hrs}h`} tone="danger" />
            </Link>
          );
        })}

        {draftJobs.slice(0, 2).map((job) => (
          <Link
            key={job.id}
            href="/admin/jobs"
            className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 transition-colors hover:border-primary/40"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <BriefcaseIcon className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {job.title}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {job.company.name} · Job Draft
                </p>
              </div>
            </div>
            <StatusBadge label="Draft" tone="warning" />
          </Link>
        ))}

        {draftCourses.slice(0, 2).map((course) => (
          <Link
            key={course.id}
            href={`/admin/courses/${course.id}`}
            className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 transition-colors hover:border-primary/40"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <GraduationCapIcon className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {course.title}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {course.instructor_name} · Course Draft
                </p>
              </div>
            </div>
            <StatusBadge label="Unpublished" tone="warning" />
          </Link>
        ))}

        {expiringJobs.length === 0 &&
        draftJobs.length === 0 &&
        draftCourses.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
            No expiring jobs or unpublished drafts in queue.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function ContentHealthBoth() {
  const jobsQuery = useAdminJobsSuspense();
  const coursesQuery = useAdminCoursesSuspense();
  return (
    <ContentHealthCard
      expiringJobs={getExpiringSoonAdminJobs(jobsQuery.data.items)}
      draftJobs={getDraftAdminJobs(jobsQuery.data.items)}
      draftCourses={getDraftAdminCourses(coursesQuery.data.items)}
      canWriteJobs
      canWriteCourses
    />
  );
}

function ContentHealthJobsOnly() {
  const jobsQuery = useAdminJobsSuspense();
  return (
    <ContentHealthCard
      expiringJobs={getExpiringSoonAdminJobs(jobsQuery.data.items)}
      draftJobs={getDraftAdminJobs(jobsQuery.data.items)}
      draftCourses={[]}
      canWriteJobs
      canWriteCourses={false}
    />
  );
}

function ContentHealthCoursesOnly() {
  const coursesQuery = useAdminCoursesSuspense();
  return (
    <ContentHealthCard
      expiringJobs={[]}
      draftJobs={[]}
      draftCourses={getDraftAdminCourses(coursesQuery.data.items)}
      canWriteJobs={false}
      canWriteCourses
    />
  );
}

export function ContentHealthPanel() {
  const { hasPermission } = useAuth();
  const canWriteJobs = hasPermission("jobs:write");
  const canWriteCourses = hasPermission("courses:write");

  if (!canWriteJobs && !canWriteCourses) return null;
  if (canWriteJobs && canWriteCourses) return <ContentHealthBoth />;
  if (canWriteJobs) return <ContentHealthJobsOnly />;
  return <ContentHealthCoursesOnly />;
}
