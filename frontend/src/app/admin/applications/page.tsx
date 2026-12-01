"use client";

import { useQuery } from "@tanstack/react-query";
import { ClipboardListIcon } from "lucide-react";
import { AdminNav } from "@/components/admin/admin-nav";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { fetchAdminApplications } from "@/lib/admin-client";
import { isServiceUnavailableError } from "@/lib/jobs-client";

function AdminApplicationsContent() {
  const { isAuthenticated } = useAuth();
  const appsQuery = useQuery({
    queryKey: ["admin-applications"],
    queryFn: () => fetchAdminApplications(),
    enabled: isAuthenticated,
    retry: false,
  });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader
        title="Applicant Pipeline"
        description="Review candidate applications and manage hiring stages."
      />
      <AdminNav />

      {appsQuery.isLoading ? (
        <CardListSkeleton count={3} />
      ) : appsQuery.isError ? (
        isServiceUnavailableError(appsQuery.error) ? (
          <EmptyState
            icon={ClipboardListIcon}
            title="Admin applications API is not available yet"
            description="Applicant tracking will become active once /api/v1/admin/applications is enabled on the backend."
            action={
              <Button variant="outline" onClick={() => appsQuery.refetch()}>
                Retry
              </Button>
            }
          />
        ) : (
          <ErrorBanner
            message="Failed to load applications."
            onRetry={() => appsQuery.refetch()}
          />
        )
      ) : (appsQuery.data?.items ?? []).length === 0 ? (
        <EmptyState
          icon={ClipboardListIcon}
          title="No applications received yet"
          description="Candidate submissions will appear here once jobs are published."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {appsQuery.data?.items.map((app) => (
            <div
              key={app.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-4 text-sm"
            >
              <div>
                <p className="font-medium">{app.job_title}</p>
                <p className="text-xs text-muted-foreground">
                  {app.company_name} · CV: {app.cv_title}
                </p>
              </div>
              <StatusBadge label={app.status} tone="info" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminApplicationsPage() {
  return (
    <RequireAuth requireAdmin requirePermission="applications:read">
      <AdminApplicationsContent />
    </RequireAuth>
  );
}
