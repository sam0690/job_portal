"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  BriefcaseIcon,
  ClipboardListIcon,
  GraduationCapIcon,
  ScrollTextIcon,
  UsersIcon,
} from "lucide-react";
import { AdminNav } from "@/components/admin/admin-nav";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { fetchAdminAnalyticsSummary } from "@/lib/admin-client";

function AdminHomeContent() {
  const { user, isSuperAdmin, hasPermission } = useAuth();
  const analyticsQuery = useQuery({
    queryKey: ["admin-analytics-summary"],
    queryFn: fetchAdminAnalyticsSummary,
    enabled: Boolean(user),
  });
  if (!user) return null;

  const summary = analyticsQuery.data;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader
        title="Admin Console"
        description={`Internal operations workspace for ${user.full_name}`}
        actions={<Badge variant="secondary">{user.role}</Badge>}
      />

      <AdminNav />

      {summary ? (
        <section
          aria-label="Platform analytics summary"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Published Jobs</CardDescription>
              <CardTitle className="text-2xl">{summary.jobs.published}</CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              {summary.jobs.total} total · {summary.jobs.total_views} views
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Job Applications</CardDescription>
              <CardTitle className="text-2xl">{summary.applications.total}</CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              +{summary.applications.last_7_days} in last 7d ·{" "}
              {summary.applications.by_status.SHORTLISTED ?? 0} shortlisted
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Active Enrollments</CardDescription>
              <CardTitle className="text-2xl">
                {summary.courses.active_enrollments}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              {summary.courses.published_courses} published courses
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Paid Revenue (NPR)</CardDescription>
              <CardTitle className="text-2xl">
                NPR {Number(summary.commerce.total_revenue_npr).toLocaleString()}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              {summary.commerce.paid_orders} paid ·{" "}
              {summary.commerce.pending_manual_orders} pending manual
            </CardContent>
          </Card>
        </section>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {hasPermission("jobs:write") ? (
          <Card>
            <CardHeader>
              <BriefcaseIcon className="size-5 text-primary" aria-hidden="true" />
              <CardTitle>Jobs &amp; Companies</CardTitle>
              <CardDescription>
                Create, schedule, publish, and archive curated vacancies.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="sm" variant="outline">
                <Link href="/admin/jobs">Manage Jobs</Link>
              </Button>
            </CardContent>
          </Card>
        ) : null}

        {hasPermission("applications:read") ? (
          <Card>
            <CardHeader>
              <ClipboardListIcon className="size-5 text-primary" aria-hidden="true" />
              <CardTitle>Applicant Pipeline</CardTitle>
              <CardDescription>
                Review submissions, update statuses, and audit CV access.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="sm" variant="outline">
                <Link href="/admin/applications">View Applications</Link>
              </Button>
            </CardContent>
          </Card>
        ) : null}

        {hasPermission("courses:write") ? (
          <Card>
            <CardHeader>
              <GraduationCapIcon className="size-5 text-primary" aria-hidden="true" />
              <CardTitle>Courses &amp; Curriculum</CardTitle>
              <CardDescription>
                Manage courses, modules, lessons, and downloadable resources.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="sm" variant="outline">
                <Link href="/admin/courses">Manage Courses</Link>
              </Button>
            </CardContent>
          </Card>
        ) : null}

        {isSuperAdmin ? (
          <Card>
            <CardHeader>
              <UsersIcon className="size-5 text-primary" aria-hidden="true" />
              <CardTitle>Staff &amp; RBAC</CardTitle>
              <CardDescription>
                Create internal ADMIN accounts and assign granular permissions.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="sm">
                <Link href="/admin/staff">Manage Staff</Link>
              </Button>
            </CardContent>
          </Card>
        ) : null}

        {hasPermission("audit:read") ? (
          <Card>
            <CardHeader>
              <ScrollTextIcon className="size-5 text-primary" aria-hidden="true" />
              <CardTitle>Audit Logs</CardTitle>
              <CardDescription>
                Inspect immutable security, RBAC, and administrative event logs.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="sm" variant="outline">
                <Link href="/admin/audit-logs">View Audit Logs</Link>
              </Button>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

export default function AdminPage() {
  return (
    <RequireAuth requireAdmin>
      <AdminHomeContent />
    </RequireAuth>
  );
}
