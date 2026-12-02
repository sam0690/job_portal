"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckIcon,
  ExternalLinkIcon,
  FileTextIcon,
  Loader2Icon,
  LockIcon,
  SaveIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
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
import {
  formatRelativeTime,
  getApplicationStatusMeta,
} from "@/features/shared/lib/status-semantics";
import {
  fetchAdminApplicationDetail,
  getAdminApplicationCvDownloadUrl,
  updateAdminApplicationNotes,
  updateAdminApplicationStatus,
} from "@/lib/admin-client";
import { ApiError } from "@/lib/api-client";
import type { ApplicationStatus } from "@/types/portal";

interface ApplicantReviewDrawerProps {
  applicationId: string | null;
  onOpenChange: (open: boolean) => void;
}

export function ApplicantReviewDrawer({
  applicationId,
  onOpenChange,
}: ApplicantReviewDrawerProps) {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canViewCv = hasPermission("candidates:view_cv");

  const [notesDraft, setNotesDraft] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ["admin-application-detail", applicationId],
    queryFn: () => fetchAdminApplicationDetail(applicationId!),
    enabled: Boolean(applicationId),
  });

  const detail = detailQuery.data;
  const effectiveNotes = notesDraft ?? detail?.internal_notes ?? "";
  const notesDirty =
    notesDraft !== null && notesDraft !== (detail?.internal_notes ?? "");

  const cvUrlQuery = useQuery({
    queryKey: ["admin-application-cv-url", applicationId],
    queryFn: () => getAdminApplicationCvDownloadUrl(applicationId!),
    enabled: Boolean(applicationId && canViewCv && detail && !detail.cv_is_deleted),
    staleTime: 60_000,
    retry: false,
  });

  const statusMutation = useMutation({
    mutationFn: (payload: { status: ApplicationStatus; note?: string }) =>
      updateAdminApplicationStatus(applicationId!, payload),
    onSuccess: (_updated, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-applications"] });
      void queryClient.invalidateQueries({
        queryKey: ["admin-analytics-summary"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["admin-application-detail", applicationId],
      });
      toast.success(`Candidate marked as ${variables.status}`);
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to update status"
      );
    },
  });

  const notesMutation = useMutation({
    mutationFn: (internalNotes: string | null) =>
      updateAdminApplicationNotes(applicationId!, internalNotes),
    onSuccess: () => {
      setNotesDraft(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-applications"] });
      void queryClient.invalidateQueries({
        queryKey: ["admin-application-detail", applicationId],
      });
      toast.success("Internal note saved");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to save internal note"
      );
    },
  });

  const statusMeta = detail
    ? getApplicationStatusMeta(detail.status)
    : { label: "Loading", tone: "neutral" as const };

  const isTerminal =
    detail?.status === "HIRED" ||
    detail?.status === "REJECTED" ||
    detail?.status === "WITHDRAWN";

  return (
    <Sheet
      open={Boolean(applicationId)}
      onOpenChange={(open) => {
        if (!open) setNotesDraft(null);
        onOpenChange(open);
      }}
    >
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-5xl"
      >
        <SheetHeader className="border-b border-border px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
            <div>
              <SheetTitle>
                {detail ? detail.candidate_name : "Loading applicant..."}
              </SheetTitle>
              <SheetDescription>
                {detail
                  ? `${detail.candidate_email} · Applied for ${detail.job_title} (${detail.company_name})`
                  : "Fetching candidate submission and audited CV preview"}
              </SheetDescription>
            </div>
            {detail ? (
              <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
            ) : null}
          </div>
        </SheetHeader>

        {/* Main 2-pane review body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12 lg:overflow-hidden">
          {/* Left Pane: Details, Cover Letter, History & Notes */}
          <div className="flex flex-col gap-5 border-b border-border p-6 lg:col-span-5 lg:overflow-y-auto lg:border-r lg:border-b-0">
            {detailQuery.isLoading ? (
              <div className="space-y-4">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-28 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : detail ? (
              <>
                <div className="space-y-1.5">
                  <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Submission Metadata
                  </h3>
                  <div className="rounded-lg border border-border bg-surface/40 p-3 text-xs">
                    <div className="flex justify-between py-1">
                      <span className="text-muted-foreground">Submitted CV</span>
                      <span className="font-medium text-foreground">
                        {detail.cv_title}
                      </span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-muted-foreground">Applied</span>
                      <span className="text-foreground">
                        {formatRelativeTime(detail.created_at)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-muted-foreground">Last Updated</span>
                      <span className="text-foreground">
                        {formatRelativeTime(detail.updated_at)}
                      </span>
                    </div>
                  </div>
                </div>

                {detail.cover_letter ? (
                  <div className="space-y-1.5">
                    <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      Cover Letter
                    </h3>
                    <div className="rounded-lg border border-border p-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                      {detail.cover_letter}
                    </div>
                  </div>
                ) : null}

                <div className="space-y-2">
                  <Label htmlFor="drawer-internal-notes">
                    Internal Reviewer Notes
                  </Label>
                  <textarea
                    id="drawer-internal-notes"
                    rows={4}
                    value={effectiveNotes}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Add private screening notes for the hiring team..."
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/30 focus:outline-none"
                  />
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Status History
                  </h3>
                  {detail.history.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No status transitions recorded yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {detail.history.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-md border border-border/80 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-foreground">
                              {item.from_status ? `${item.from_status} → ` : ""}
                              {item.to_status}
                            </span>
                            <span className="text-muted-foreground">
                              {formatRelativeTime(item.created_at)}
                            </span>
                          </div>
                          {item.changed_by_name ? (
                            <p className="text-muted-foreground">
                              By {item.changed_by_name}
                            </p>
                          ) : null}
                          {item.note ? (
                            <p className="mt-1 text-foreground">{item.note}</p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <p className="text-sm text-rose-600">
                Failed to load application details.
              </p>
            )}
          </div>

          {/* Right Pane: Audited Short-Lived B2 Inline PDF Viewer */}
          <div className="flex flex-col bg-surface/30 p-6 lg:col-span-7 lg:overflow-hidden">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <FileTextIcon className="size-4 text-primary" />
                <span>
                  {detail?.cv_title ?? "Resume PDF"} (Audited B2 Presigned View)
                </span>
              </div>
              {cvUrlQuery.data?.download_url ? (
                <Button variant="outline" size="xs" asChild>
                  <a
                    href={cvUrlQuery.data.download_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLinkIcon className="size-3" />
                    Open PDF
                  </a>
                </Button>
              ) : null}
            </div>

            {!canViewCv ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-card p-6 text-center">
                <LockIcon className="size-6 text-muted-foreground" />
                <p className="text-sm font-medium text-foreground">
                  CV Preview Restricted
                </p>
                <p className="max-w-xs text-xs text-muted-foreground">
                  You need the <code>candidates:view_cv</code> permission to view private candidate PDFs.
                </p>
              </div>
            ) : detail?.cv_is_deleted ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-card p-6 text-center">
                <p className="text-sm font-medium text-foreground">
                  CV Deleted by Candidate
                </p>
                <p className="text-xs text-muted-foreground">
                  The candidate removed this CV file from their vault.
                </p>
              </div>
            ) : cvUrlQuery.isLoading || detailQuery.isLoading ? (
              <div className="flex flex-1 items-center justify-center rounded-lg border border-border bg-card">
                <Loader2Icon className="size-5 animate-spin text-muted-foreground" />
              </div>
            ) : cvUrlQuery.data?.download_url ? (
              <div className="min-h-[380px] flex-1 overflow-hidden rounded-lg border border-border bg-card">
                <iframe
                  src={cvUrlQuery.data.download_url}
                  title={cvUrlQuery.data.filename}
                  className="h-full w-full"
                />
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border bg-card p-6 text-xs text-muted-foreground">
                Unable to load presigned PDF preview.
              </div>
            )}
          </div>
        </div>

        {/* Sticky Status Actions Footer */}
        <SheetFooter className="flex-row flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-6 py-4">
          <Button
            variant="outline"
            size="sm"
            disabled={
              !detail || !notesDirty || notesMutation.isPending
            }
            onClick={() =>
              notesMutation.mutate(
                effectiveNotes.trim() ? effectiveNotes.trim() : null
              )
            }
          >
            {notesMutation.isPending ? (
              <Loader2Icon className="size-3.5 animate-spin" />
            ) : (
              <SaveIcon className="size-3.5" />
            )}
            Save Internal Note
          </Button>

          <div className="flex items-center gap-2">
            <Button
              variant="destructive"
              size="sm"
              disabled={!detail || isTerminal || statusMutation.isPending}
              onClick={() => statusMutation.mutate({ status: "REJECTED" })}
            >
              <XIcon className="size-3.5" />
              Reject
            </Button>
            <Button
              size="sm"
              disabled={
                !detail ||
                isTerminal ||
                detail?.status === "SHORTLISTED" ||
                statusMutation.isPending
              }
              onClick={() => statusMutation.mutate({ status: "SHORTLISTED" })}
            >
              {statusMutation.isPending ? (
                <Loader2Icon className="size-3.5 animate-spin" />
              ) : (
                <CheckIcon className="size-3.5" />
              )}
              Shortlist Candidate
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
