"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDownIcon, ChevronUpIcon, ClipboardListIcon } from "lucide-react";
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
  fetchMyApplicationDetail,
  fetchMyApplications,
  withdrawApplication,
} from "@/lib/jobs-client";
import type { ApplicationStatus } from "@/types/portal";

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "All statuses" },
  { value: "SUBMITTED", label: "Submitted" },
  { value: "UNDER_REVIEW", label: "Under Review" },
  { value: "SHORTLISTED", label: "Shortlisted" },
  { value: "INTERVIEW", label: "Interview" },
  { value: "OFFERED", label: "Offered" },
  { value: "HIRED", label: "Hired" },
  { value: "REJECTED", label: "Rejected" },
  { value: "WITHDRAWN", label: "Withdrawn" },
];

function statusTone(
  status: ApplicationStatus
): "success" | "danger" | "warning" | "info" {
  if (status === "HIRED" || status === "OFFERED") return "success";
  if (status === "REJECTED" || status === "WITHDRAWN") return "danger";
  if (status === "INTERVIEW" || status === "SHORTLISTED") return "warning";
  return "info";
}

function ApplicationTimeline({ applicationId }: { applicationId: string }) {
  const detailQuery = useQuery({
    queryKey: ["my-application-detail", applicationId],
    queryFn: () => fetchMyApplicationDetail(applicationId),
  });

  if (detailQuery.isLoading) {
    return (
      <p className="pt-2 text-xs text-muted-foreground">Loading timeline...</p>
    );
  }
  if (detailQuery.isError || !detailQuery.data) {
    return (
      <p className="pt-2 text-xs text-destructive">
        Could not load application timeline.
      </p>
    );
  }

  const detail = detailQuery.data;

  return (
    <div className="mt-3 space-y-3 border-t pt-3 text-xs">
      {detail.cover_letter ? (
        <div>
          <p className="font-medium text-foreground">Cover Letter</p>
          <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
            {detail.cover_letter}
          </p>
        </div>
      ) : null}
      <div>
        <p className="font-medium text-foreground">Status Timeline</p>
        <ol className="mt-2 space-y-2 border-l pl-3">
          {detail.history.map((item) => (
            <li key={item.id} className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">
                  {item.to_status.replaceAll("_", " ")}
                </span>
                <span className="text-muted-foreground">
                  {new Date(item.created_at).toLocaleString()}
                </span>
              </div>
              {item.note ? (
                <p className="text-muted-foreground">{item.note}</p>
              ) : null}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function ApplicationsContent() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const appsQuery = useQuery({
    queryKey: ["my-applications", statusFilter],
    queryFn: () => fetchMyApplications(1, statusFilter || undefined),
    enabled: isAuthenticated,
    retry: false,
  });

  const withdrawMutation = useMutation({
    mutationFn: (id: string) => withdrawApplication(id),
    onSuccess: (_data, id) => {
      void queryClient.invalidateQueries({ queryKey: ["my-applications"] });
      void queryClient.invalidateQueries({
        queryKey: ["my-application-detail", id],
      });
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
        actions={
          <select
            aria-label="Filter applications by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        }
      />
      <DashboardNav />

      {appsQuery.isLoading ? (
        <CardListSkeleton count={3} />
      ) : appsQuery.isError ? (
        <ErrorBanner
          message="Failed to load your applications."
          onRetry={() => appsQuery.refetch()}
        />
      ) : (appsQuery.data?.items ?? []).length === 0 ? (
        <EmptyState
          icon={ClipboardListIcon}
          title={
            statusFilter
              ? "No applications match this status"
              : "No applications submitted yet"
          }
          description="Once you apply for a role, you can track shortlist, interview, and decision updates here."
          action={
            <Button asChild>
              <Link href="/jobs">Browse Jobs</Link>
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          {appsQuery.data?.items.map((app) => {
            const isExpanded = expandedId === app.id;
            return (
              <div key={app.id} className="rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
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
                      label={app.status.replaceAll("_", " ")}
                      tone={statusTone(app.status)}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setExpandedId(isExpanded ? null : app.id)
                      }
                    >
                      {isExpanded ? (
                        <>
                          Hide Timeline
                          <ChevronUpIcon className="ml-1 size-3.5" />
                        </>
                      ) : (
                        <>
                          Timeline
                          <ChevronDownIcon className="ml-1 size-3.5" />
                        </>
                      )}
                    </Button>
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
                {isExpanded ? <ApplicationTimeline applicationId={app.id} /> : null}
              </div>
            );
          })}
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
