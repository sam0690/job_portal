"use client";

import Link from "next/link";
import {
  AlertTriangleIcon,
  ClipboardListIcon,
  FileEditIcon,
  ReceiptIcon,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  getDraftAdminCourses,
  getDraftAdminJobs,
  getExpiringSoonAdminJobs,
  useAdminAnalyticsSuspense,
  useAdminCoursesSuspense,
  useAdminJobsSuspense,
  useAdminPendingOrdersSuspense,
} from "@/features/admin-dashboard/hooks/use-admin-dashboard";
import { WidgetBoundary } from "@/features/shared/components/widget-boundary";
import { Skeleton } from "@/components/ui/skeleton";

function TriageCardSkeleton() {
  return (
    <Card className="border-border bg-card">
      <CardContent className="space-y-2 py-4">
        <Skeleton className="h-3.5 w-28" />
        <Skeleton className="h-7 w-12" />
        <Skeleton className="h-3 w-36" />
      </CardContent>
    </Card>
  );
}

function UnreviewedAppsCard() {
  const analyticsQuery = useAdminAnalyticsSuspense();
  const submitted = analyticsQuery.data.applications.by_status.SUBMITTED ?? 0;

  return (
    <Link href="/admin/applications" className="block">
      <Card className="h-full border-amber-700/25 bg-amber-50/40 transition-colors hover:border-amber-700/50 dark:border-amber-800/50 dark:bg-amber-950/20">
        <CardContent className="flex flex-col gap-1.5 py-4">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Unreviewed Applications</span>
            <ClipboardListIcon className="size-3.5 text-amber-700 dark:text-amber-400" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-2xl font-semibold tracking-tight text-foreground">
              {submitted}
            </span>
            {submitted > 0 ? (
              <StatusBadge label="Needs Review" tone="warning" />
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            Submitted candidates awaiting triage &rarr;
          </p>
        </CardContent>
      </Card>
    </Link>
  );
}

function ExpiringJobsCard() {
  const jobsQuery = useAdminJobsSuspense();
  const expiringCount = getExpiringSoonAdminJobs(jobsQuery.data.items).length;

  return (
    <Link href="/admin/jobs" className="block">
      <Card className="h-full border-rose-700/25 bg-rose-50/40 transition-colors hover:border-rose-700/50 dark:border-rose-800/50 dark:bg-rose-950/20">
        <CardContent className="flex flex-col gap-1.5 py-4">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Jobs Expiring &lt;48h</span>
            <AlertTriangleIcon className="size-3.5 text-rose-700 dark:text-rose-400" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-2xl font-semibold tracking-tight text-foreground">
              {expiringCount}
            </span>
            {expiringCount > 0 ? (
              <StatusBadge label="Expiring Soon" tone="danger" />
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            Extend deadline or archive &rarr;
          </p>
        </CardContent>
      </Card>
    </Link>
  );
}

function PendingPaymentsCard() {
  const pendingOrdersQuery = useAdminPendingOrdersSuspense();
  const pendingCount = pendingOrdersQuery.data.meta.total_items;

  return (
    <Link href="/admin/orders" className="block">
      <Card className="h-full border-amber-700/25 bg-amber-50/40 transition-colors hover:border-amber-700/50 dark:border-amber-800/50 dark:bg-amber-950/20">
        <CardContent className="flex flex-col gap-1.5 py-4">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Pending Payment Verifications</span>
            <ReceiptIcon className="size-3.5 text-amber-700 dark:text-amber-400" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-2xl font-semibold tracking-tight text-foreground">
              {pendingCount}
            </span>
            {pendingCount > 0 ? (
              <StatusBadge label="Verify" tone="warning" />
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            eSewa, Khalti &amp; manual bank transfers &rarr;
          </p>
        </CardContent>
      </Card>
    </Link>
  );
}

function DraftCard({
  totalDrafts,
  subtitle,
  href,
}: {
  totalDrafts: number;
  subtitle: string;
  href: string;
}) {
  return (
    <Link href={href} className="block">
      <Card className="h-full border-border bg-card transition-colors hover:border-primary/40">
        <CardContent className="flex flex-col gap-1.5 py-4">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Draft Jobs &amp; Courses</span>
            <FileEditIcon className="size-3.5 text-muted-foreground" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-2xl font-semibold tracking-tight text-foreground">
              {totalDrafts}
            </span>
            {totalDrafts > 0 ? (
              <StatusBadge label="Unpublished" tone="warning" />
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </CardContent>
      </Card>
    </Link>
  );
}

function DraftJobsAndCoursesBoth() {
  const jobsQuery = useAdminJobsSuspense();
  const coursesQuery = useAdminCoursesSuspense();
  const draftJobs = getDraftAdminJobs(jobsQuery.data.items).length;
  const draftCourses = getDraftAdminCourses(coursesQuery.data.items).length;
  return (
    <DraftCard
      totalDrafts={draftJobs + draftCourses}
      subtitle={`${draftJobs} draft jobs · ${draftCourses} draft courses`}
      href="/admin/jobs"
    />
  );
}

function DraftJobsOnly() {
  const jobsQuery = useAdminJobsSuspense();
  const draftJobs = getDraftAdminJobs(jobsQuery.data.items).length;
  return (
    <DraftCard
      totalDrafts={draftJobs}
      subtitle={`${draftJobs} draft jobs awaiting publish`}
      href="/admin/jobs"
    />
  );
}

function DraftCoursesOnly() {
  const coursesQuery = useAdminCoursesSuspense();
  const draftCourses = getDraftAdminCourses(coursesQuery.data.items).length;
  return (
    <DraftCard
      totalDrafts={draftCourses}
      subtitle={`${draftCourses} unpublished courses`}
      href="/admin/courses"
    />
  );
}

function DraftJobsAndCoursesCount({
  canWriteJobs,
  canWriteCourses,
}: {
  canWriteJobs: boolean;
  canWriteCourses: boolean;
}) {
  if (canWriteJobs && canWriteCourses) return <DraftJobsAndCoursesBoth />;
  if (canWriteJobs) return <DraftJobsOnly />;
  return <DraftCoursesOnly />;
}

export function PendingTriageStrip() {
  const { hasPermission } = useAuth();
  const canReadApps = hasPermission("applications:read");
  const canWriteJobs = hasPermission("jobs:write");
  const canWriteCourses = hasPermission("courses:write");
  const canManageOrders = hasPermission("orders:manage");

  if (!canReadApps && !canWriteJobs && !canWriteCourses && !canManageOrders) {
    return null;
  }

  return (
    <section
      aria-label="Pending work triage"
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      {canReadApps ? (
        <WidgetBoundary
          fallback={<TriageCardSkeleton />}
          errorTitle="Applications triage unavailable"
        >
          <UnreviewedAppsCard />
        </WidgetBoundary>
      ) : null}

      {canWriteJobs ? (
        <WidgetBoundary
          fallback={<TriageCardSkeleton />}
          errorTitle="Expiring jobs triage unavailable"
        >
          <ExpiringJobsCard />
        </WidgetBoundary>
      ) : null}

      {canManageOrders ? (
        <WidgetBoundary
          fallback={<TriageCardSkeleton />}
          errorTitle="Payment triage unavailable"
        >
          <PendingPaymentsCard />
        </WidgetBoundary>
      ) : null}

      {canWriteJobs || canWriteCourses ? (
        <WidgetBoundary
          fallback={<TriageCardSkeleton />}
          errorTitle="Drafts triage unavailable"
        >
          <DraftJobsAndCoursesCount
            canWriteJobs={canWriteJobs}
            canWriteCourses={canWriteCourses}
          />
        </WidgetBoundary>
      ) : null}
    </section>
  );
}
