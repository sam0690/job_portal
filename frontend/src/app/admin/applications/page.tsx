"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardListIcon,
  DownloadIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { AdminNav } from "@/components/admin/admin-nav";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  fetchAdminApplicationDetail,
  fetchAdminApplications,
  getAdminApplicationCvDownloadUrl,
  updateAdminApplicationNotes,
  updateAdminApplicationStatus,
} from "@/lib/admin-client";
import { ApiError } from "@/lib/api-client";
import type { ApplicationStatus } from "@/types/portal";

const ALLOWED_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  SUBMITTED: [
    "UNDER_REVIEW",
    "SHORTLISTED",
    "INTERVIEW",
    "OFFERED",
    "HIRED",
    "REJECTED",
  ],
  UNDER_REVIEW: ["SHORTLISTED", "INTERVIEW", "OFFERED", "HIRED", "REJECTED"],
  SHORTLISTED: ["UNDER_REVIEW", "INTERVIEW", "OFFERED", "HIRED", "REJECTED"],
  INTERVIEW: ["SHORTLISTED", "OFFERED", "HIRED", "REJECTED"],
  OFFERED: ["HIRED", "REJECTED"],
  HIRED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

function statusTone(
  status: ApplicationStatus
): "success" | "danger" | "warning" | "info" {
  if (status === "HIRED" || status === "OFFERED") return "success";
  if (status === "REJECTED" || status === "WITHDRAWN") return "danger";
  if (status === "INTERVIEW" || status === "SHORTLISTED") return "warning";
  return "info";
}

function ApplicationDetailPanel({
  applicationId,
  onClose,
}: {
  applicationId: string;
  onClose: () => void;
}) {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canViewCv = hasPermission("candidates:view_cv");

  const detailQuery = useQuery({
    queryKey: ["admin-application-detail", applicationId],
    queryFn: () => fetchAdminApplicationDetail(applicationId),
  });

  const [nextStatus, setNextStatus] = useState<ApplicationStatus | "">("");
  const [note, setNote] = useState("");
  const [internalNotesDraft, setInternalNotesDraft] = useState<string | null>(
    null
  );

  const statusMutation = useMutation({
    mutationFn: (payload: { status: ApplicationStatus; note?: string }) =>
      updateAdminApplicationStatus(applicationId, payload),
    onSuccess: () => {
      setNextStatus("");
      setNote("");
      void queryClient.invalidateQueries({ queryKey: ["admin-applications"] });
      void queryClient.invalidateQueries({
        queryKey: ["admin-application-detail", applicationId],
      });
      toast.success("Application status updated");
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError ? err.message : "Failed to update status"
      ),
  });

  const notesMutation = useMutation({
    mutationFn: (notes: string | null) =>
      updateAdminApplicationNotes(applicationId, notes),
    onSuccess: () => {
      setInternalNotesDraft(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-applications"] });
      void queryClient.invalidateQueries({
        queryKey: ["admin-application-detail", applicationId],
      });
      toast.success("Internal notes saved");
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError ? err.message : "Failed to save notes"
      ),
  });

  const downloadMutation = useMutation({
    mutationFn: () => getAdminApplicationCvDownloadUrl(applicationId),
    onSuccess: (res) => {
      window.open(res.download_url, "_blank", "noopener,noreferrer");
      toast.success(`Opening ${res.filename} (download audited)`);
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError ? err.message : "Failed to get CV download URL"
      ),
  });

  if (detailQuery.isLoading) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-muted-foreground">
          Loading application details...
        </CardContent>
      </Card>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <ErrorBanner
        message="Failed to load application details."
        onRetry={() => detailQuery.refetch()}
      />
    );
  }

  const app = detailQuery.data;
  const availableTransitions = ALLOWED_TRANSITIONS[app.status] ?? [];
  const effectiveNotes =
    internalNotesDraft !== null ? internalNotesDraft : (app.internal_notes ?? "");

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 border-b pb-4">
        <div className="space-y-1">
          <CardTitle className="text-lg">{app.candidate_name}</CardTitle>
          <p className="text-xs text-muted-foreground">
            {app.candidate_email} · {app.job_title} ({app.company_name})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge
            label={app.status.replaceAll("_", " ")}
            tone={statusTone(app.status)}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close application details"
            onClick={onClose}
          >
            <XIcon className="size-4" />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-6 pt-5 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/30 p-3">
          <div>
            <p className="font-medium">
              CV: {app.cv_title}
              {app.cv_is_deleted ? " (Archived by candidate)" : ""}
            </p>
            <p className="text-xs text-muted-foreground">
              Applied on {new Date(app.created_at).toLocaleString()}
            </p>
          </div>
          {canViewCv ? (
            <Button
              size="sm"
              variant="outline"
              disabled={downloadMutation.isPending}
              onClick={() => downloadMutation.mutate()}
            >
              <DownloadIcon className="mr-1.5 size-4" />
              {downloadMutation.isPending ? "Preparing..." : "Download CV"}
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground">
              Requires candidates:view_cv permission
            </span>
          )}
        </div>

        {app.cover_letter ? (
          <div>
            <p className="font-medium">Cover Letter</p>
            <p className="mt-1 whitespace-pre-wrap rounded-md border bg-background p-3 text-xs text-muted-foreground">
              {app.cover_letter}
            </p>
          </div>
        ) : null}

        {availableTransitions.length > 0 ? (
          <form
            className="space-y-3 rounded-md border p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!nextStatus) return;
              statusMutation.mutate({
                status: nextStatus,
                note: note.trim() || undefined,
              });
            }}
          >
            <p className="font-medium">Update Stage</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                value={nextStatus}
                onChange={(e) =>
                  setNextStatus(e.target.value as ApplicationStatus | "")
                }
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              >
                <option value="">Select next stage...</option>
                {availableTransitions.map((st) => (
                  <option key={st} value={st}>
                    {st.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional note for candidate / timeline"
              />
            </div>
            <Button
              type="submit"
              size="sm"
              disabled={!nextStatus || statusMutation.isPending}
            >
              {statusMutation.isPending ? "Updating..." : "Update Status"}
            </Button>
          </form>
        ) : null}

        <div className="space-y-2">
          <label className="block font-medium">
            Internal Recruiter Notes (Admin Only)
          </label>
          <textarea
            rows={3}
            value={effectiveNotes}
            onChange={(e) => setInternalNotesDraft(e.target.value)}
            placeholder="Private interview feedback or screening notes..."
            className="w-full rounded-md border border-input bg-background p-2 text-xs"
          />
          <Button
            size="sm"
            variant="outline"
            disabled={notesMutation.isPending || internalNotesDraft === null}
            onClick={() =>
              notesMutation.mutate(
                effectiveNotes.trim() ? effectiveNotes.trim() : null
              )
            }
          >
            {notesMutation.isPending ? "Saving..." : "Save Notes"}
          </Button>
        </div>

        <div>
          <p className="font-medium">Status History</p>
          <ol className="mt-2 space-y-2 border-l pl-3 text-xs">
            {app.history.map((item) => (
              <li key={item.id} className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    {item.from_status
                      ? `${item.from_status.replaceAll("_", " ")} → ${item.to_status.replaceAll("_", " ")}`
                      : item.to_status.replaceAll("_", " ")}
                  </span>
                  <span className="text-muted-foreground">
                    {new Date(item.created_at).toLocaleString()}
                  </span>
                  {item.changed_by_name ? (
                    <span className="text-muted-foreground">
                      by {item.changed_by_name}
                    </span>
                  ) : null}
                </div>
                {item.note ? (
                  <p className="text-muted-foreground">{item.note}</p>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      </CardContent>
    </Card>
  );
}

function AdminApplicationsContent() {
  const { isAuthenticated } = useAuth();
  const [statusFilter, setStatusFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const appsQuery = useQuery({
    queryKey: ["admin-applications", statusFilter, searchQuery],
    queryFn: () =>
      fetchAdminApplications({
        page: 1,
        status: statusFilter || undefined,
        q: searchQuery || undefined,
      }),
    enabled: isAuthenticated,
    retry: false,
  });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader
        title="Applicant Pipeline"
        description="Review candidate applications, manage hiring stages, and download audited CVs."
      />
      <AdminNav />

      <form
        className="flex flex-wrap items-center gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setSearchQuery(searchInput.trim());
        }}
      >
        <div className="relative min-w-[240px] flex-1">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by candidate name, email, or job title..."
            className="pl-8"
          />
        </div>
        <select
          aria-label="Filter by application status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">All stages</option>
          <option value="SUBMITTED">Submitted</option>
          <option value="UNDER_REVIEW">Under Review</option>
          <option value="SHORTLISTED">Shortlisted</option>
          <option value="INTERVIEW">Interview</option>
          <option value="OFFERED">Offered</option>
          <option value="HIRED">Hired</option>
          <option value="REJECTED">Rejected</option>
          <option value="WITHDRAWN">Withdrawn</option>
        </select>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
      </form>

      {selectedId ? (
        <ApplicationDetailPanel
          applicationId={selectedId}
          onClose={() => setSelectedId(null)}
        />
      ) : null}

      {appsQuery.isLoading ? (
        <CardListSkeleton count={3} />
      ) : appsQuery.isError ? (
        <ErrorBanner
          message="Failed to load applications."
          onRetry={() => appsQuery.refetch()}
        />
      ) : (appsQuery.data?.items ?? []).length === 0 ? (
        <EmptyState
          icon={ClipboardListIcon}
          title="No applications found"
          description="Candidate submissions matching your filters will appear here."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {appsQuery.data?.items.map((app) => (
            <button
              key={app.id}
              type="button"
              onClick={() => setSelectedId(app.id)}
              className={`flex w-full flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-4 text-left text-sm transition-colors hover:border-primary/60 ${
                selectedId === app.id ? "border-primary ring-1 ring-primary" : ""
              }`}
            >
              <div>
                <p className="font-medium">
                  {app.candidate_name}{" "}
                  <span className="font-normal text-muted-foreground">
                    ({app.candidate_email})
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {app.job_title} · {app.company_name} · CV: {app.cv_title}
                  {app.cv_is_deleted ? " (Archived)" : ""}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted-foreground">
                  {new Date(app.created_at).toLocaleDateString()}
                </span>
                <StatusBadge
                  label={app.status.replaceAll("_", " ")}
                  tone={statusTone(app.status)}
                />
              </div>
            </button>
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
