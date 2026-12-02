"use client";

import { useState } from "react";
import Link from "next/link";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  CheckIcon,
  ClipboardListIcon,
  ExternalLinkIcon,
  FileTextIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { CandidateShell } from "@/features/candidate-dashboard/components/candidate-shell";
import { TriageFilterBar } from "@/features/shared/components/triage-filter-bar";
import { WidgetBoundary } from "@/features/shared/components/widget-boundary";
import {
  formatRelativeTime,
  getApplicationStatusMeta,
} from "@/features/shared/lib/status-semantics";
import { ApiError } from "@/lib/api-client";
import { fetchMyCVs } from "@/lib/candidate-client";
import {
  fetchMyApplicationDetail,
  fetchMyApplications,
  withdrawApplication,
} from "@/lib/jobs-client";
import { cn } from "@/lib/utils";
import type { ApplicationStatus } from "@/types/portal";

const STATUS_PILLS = [
  { label: "All", value: "" },
  { label: "Applied", value: "SUBMITTED" },
  { label: "Under Review", value: "UNDER_REVIEW" },
  { label: "Shortlisted", value: "SHORTLISTED" },
  { label: "Interview", value: "INTERVIEW" },
  { label: "Rejected", value: "REJECTED" },
];

const PIPELINE_STAGES = ["Applied", "Under Review", "Shortlisted", "Hired"];

function getStageIndex(status: ApplicationStatus): number {
  switch (status) {
    case "SUBMITTED":
      return 0;
    case "UNDER_REVIEW":
      return 1;
    case "SHORTLISTED":
    case "INTERVIEW":
    case "OFFERED":
      return 2;
    case "HIRED":
      return 3;
    default:
      return -1;
  }
}

function ApplicationsContent() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);

  const appsQuery = useSuspenseQuery({
    queryKey: ["my-applications", 1, statusFilter],
    queryFn: () => fetchMyApplications(1, statusFilter || undefined),
  });

  const cvsQuery = useSuspenseQuery({
    queryKey: ["candidate-cvs"],
    queryFn: () => fetchMyCVs(),
  });

  const detailQuery = useQuery({
    queryKey: ["my-application-detail", selectedAppId],
    queryFn: () => fetchMyApplicationDetail(selectedAppId!),
    enabled: Boolean(selectedAppId),
  });

  const withdrawMutation = useMutation({
    mutationFn: (id: string) => withdrawApplication(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["my-applications"] });
      void queryClient.invalidateQueries({
        queryKey: ["candidate-applications"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["my-application-detail", selectedAppId],
      });
      toast.success("Application withdrawn");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Failed to withdraw application"
      );
    },
  });

  const cvVersionById = new Map(
    cvsQuery.data.map((cv) => [cv.id, cv.version_number])
  );

  const filteredApps = appsQuery.data.items.filter((app) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      app.job_title.toLowerCase().includes(q) ||
      app.company_name.toLowerCase().includes(q)
    );
  });

  const detail = detailQuery.data;
  const canWithdraw =
    detail &&
    detail.status !== "HIRED" &&
    detail.status !== "REJECTED" &&
    detail.status !== "WITHDRAWN";

  return (
    <div className="space-y-4">
      <TriageFilterBar
        pills={STATUS_PILLS}
        activeValue={statusFilter}
        onPillChange={setStatusFilter}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by job title or company..."
      />

      {filteredApps.length === 0 ? (
        <EmptyState
          icon={ClipboardListIcon}
          title={
            statusFilter || search
              ? "No matching applications"
              : "No job applications yet"
          }
          description={
            statusFilter || search
              ? "Try clearing your status filter or search term."
              : "Browse open positions and submit your first application."
          }
          action={
            statusFilter || search ? (
              <Button
                variant="outline"
                onClick={() => {
                  setStatusFilter("");
                  setSearch("");
                }}
              >
                Reset Filters
              </Button>
            ) : (
              <Button asChild>
                <Link href="/jobs">Browse Open Jobs</Link>
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredApps.map((app) => {
            const meta = getApplicationStatusMeta(app.status);
            const stageIdx = getStageIndex(app.status);
            const isNegative =
              app.status === "REJECTED" || app.status === "WITHDRAWN";
            const cvVersion = cvVersionById.get(app.cv_id);

            return (
              <Card
                key={app.id}
                onClick={() => setSelectedAppId(app.id)}
                className="cursor-pointer border-border bg-card transition-colors hover:border-primary/40"
              >
                <CardContent className="flex flex-col gap-3 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        {app.job_title}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {app.company_name}
                      </p>
                    </div>
                    <StatusBadge label={meta.label} tone={meta.tone} />
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {PIPELINE_STAGES.map((stage, idx) => {
                      const completed = !isNegative && stageIdx >= idx;
                      const current = !isNegative && stageIdx === idx;
                      return (
                        <div key={stage} className="flex flex-col gap-1">
                          <div
                            className={cn(
                              "h-1.5 w-full rounded-full",
                              isNegative
                                ? "bg-rose-200 dark:bg-rose-900/50"
                                : completed
                                  ? "bg-emerald-600 dark:bg-emerald-500"
                                  : "bg-muted"
                            )}
                          />
                          <span
                            className={cn(
                              "flex items-center gap-1 text-[11px]",
                              current
                                ? "font-medium text-foreground"
                                : "text-muted-foreground"
                            )}
                          >
                            {completed ? (
                              <CheckIcon className="size-2.5 text-emerald-600 dark:text-emerald-400" />
                            ) : null}
                            {stage}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <FileTextIcon className="size-3.5" />
                      CV: {app.cv_title}
                      {cvVersion ? ` (v${cvVersion})` : ""}
                    </span>
                    <span>Updated {formatRelativeTime(app.updated_at)}</span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Slide-Over Application Detail Drawer */}
      <Sheet
        open={Boolean(selectedAppId)}
        onOpenChange={(open) => {
          if (!open) setSelectedAppId(null);
        }}
      >
        <SheetContent side="right" className="flex flex-col gap-0 p-0 sm:max-w-lg">
          <SheetHeader className="border-b border-border px-6 py-4">
            <SheetTitle>
              {detail ? detail.job_title : "Application Details"}
            </SheetTitle>
            <SheetDescription>
              {detail
                ? `${detail.company_name} · Submitted ${formatRelativeTime(detail.created_at)}`
                : "Loading full status timeline..."}
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 space-y-5 overflow-y-auto p-6">
            {detailQuery.isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-32 w-full" />
              </div>
            ) : detail ? (
              <>
                <div className="flex items-center justify-between rounded-lg border border-border bg-surface/40 p-3 text-xs">
                  <div>
                    <p className="text-muted-foreground">Submitted CV</p>
                    <p className="font-medium text-foreground">
                      {detail.cv_title}
                    </p>
                  </div>
                  <StatusBadge
                    label={getApplicationStatusMeta(detail.status).label}
                    tone={getApplicationStatusMeta(detail.status).tone}
                  />
                </div>

                {detail.cover_letter ? (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      Cover Letter
                    </p>
                    <div className="rounded-lg border border-border p-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                      {detail.cover_letter}
                    </div>
                  </div>
                ) : null}

                <div className="space-y-2">
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Status History Timeline
                  </p>
                  <ol className="space-y-3 border-l border-border pl-4">
                    {detail.history.map((item) => (
                      <li key={item.id} className="relative space-y-0.5 text-xs">
                        <span className="absolute top-1.5 -left-[21px] size-2 rounded-full bg-primary" />
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-foreground">
                            {item.from_status ? `${item.from_status} → ` : ""}
                            {item.to_status}
                          </span>
                          <span className="text-muted-foreground">
                            {formatRelativeTime(item.created_at)}
                          </span>
                        </div>
                        {item.note ? (
                          <p className="text-muted-foreground">{item.note}</p>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                </div>
              </>
            ) : null}
          </div>

          <SheetFooter className="flex-row items-center justify-between border-t border-border px-6 py-4">
            {detail ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/jobs/${detail.job_slug}`}>
                  <ExternalLinkIcon className="size-3.5" />
                  View Job
                </Link>
              </Button>
            ) : (
              <span />
            )}

            {canWithdraw ? (
              <Button
                variant="destructive"
                size="sm"
                disabled={withdrawMutation.isPending}
                onClick={() => {
                  if (detail) withdrawMutation.mutate(detail.id);
                }}
              >
                Withdraw Application
              </Button>
            ) : null}
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function ApplicationsSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-12 w-full rounded-xl" />
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-32 w-full rounded-xl" />
      ))}
    </div>
  );
}

export function CandidateApplicationsView() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;

  return (
    <CandidateShell
      title="My Applications"
      description="Track hiring progress, inspect your submitted CV version, and review status updates."
    >
      <WidgetBoundary
        fallback={<ApplicationsSkeleton />}
        errorTitle="Unable to load applications"
      >
        <ApplicationsContent />
      </WidgetBoundary>
    </CandidateShell>
  );
}
