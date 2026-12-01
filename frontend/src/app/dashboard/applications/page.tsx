"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardListIcon } from "lucide-react";
import { toast } from "sonner";
import { RequireAuth } from "@/components/auth/require-auth";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { ApiError } from "@/lib/api-client";
import {
  fetchMyApplications,
  isServiceUnavailableError,
  withdrawApplication,
} from "@/lib/jobs-client";

function ApplicationsContent() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const appsQuery = useQuery({
    queryKey: ["my-applications"],
    queryFn: () => fetchMyApplications(),
    enabled: isAuthenticated,
    retry: false,
  });

  const withdrawMutation = useMutation({
    mutationFn: (id: string) => withdrawApplication(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["my-applications"] });
      toast.success("Application withdrawn");
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : "Failed to withdraw"),
  });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader
        title="My Applications"
        description="Track the status of your submitted job applications."
      />
      <DashboardNav />

      {appsQuery.isLoading ? (
        <CardListSkeleton count={3} />
      ) : appsQuery.isError ? (
        isServiceUnavailableError(appsQuery.error) ? (
          <EmptyState
            icon={ClipboardListIcon}
            title="Applications tracking is not available yet"
            description="Application tracking will appear here once the job applications API (/api/v1/applications/me) is enabled on the backend."
            action={
              <Button asChild variant="outline">
                <Link href="/dashboard/cvs">Prepare Your CV</Link>
              </Button>
            }
          />
        ) : (
          <ErrorBanner
            message="Failed to load your applications."
            onRetry={() => appsQuery.refetch()}
          />
        )
      ) : (appsQuery.data?.items ?? []).length === 0 ? (
        <EmptyState
          icon={ClipboardListIcon}
          title="No applications submitted yet"
          description="Once you apply for a role, you can track shortlist, interview, and decision updates here."
          action={
            <Button asChild>
              <Link href="/jobs">Browse Jobs</Link>
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          {appsQuery.data?.items.map((app) => (
            <div
              key={app.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-4"
            >
              <div className="flex flex-col gap-1">
                <Link
                  href={`/jobs/${app.job_slug}`}
                  className="font-medium hover:text-primary"
                >
                  {app.job_title}
                </Link>
                <span className="text-xs text-muted-foreground">
                  {app.company_name} · CV: {app.cv_title} · Applied{" "}
                  {new Date(app.created_at).toLocaleDateString()}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge
                  label={app.status}
                  tone={
                    app.status === "HIRED" || app.status === "OFFERED"
                      ? "success"
                      : app.status === "REJECTED" || app.status === "WITHDRAWN"
                        ? "danger"
                        : "info"
                  }
                />
                {app.status !== "WITHDRAWN" &&
                app.status !== "HIRED" &&
                app.status !== "REJECTED" ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={withdrawMutation.isPending}
                    onClick={() => withdrawMutation.mutate(app.id)}
                  >
                    Withdraw
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ApplicationsPage() {
  return (
    <RequireAuth>
      <ApplicationsContent />
    </RequireAuth>
  );
}
