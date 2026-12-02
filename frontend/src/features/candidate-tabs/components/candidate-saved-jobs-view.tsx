"use client";

import { useState } from "react";
import Link from "next/link";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  BookmarkIcon,
  BriefcaseIcon,
  ClockIcon,
  MapPinIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { CandidateShell } from "@/features/candidate-dashboard/components/candidate-shell";
import { TriageFilterBar } from "@/features/shared/components/triage-filter-bar";
import { WidgetBoundary } from "@/features/shared/components/widget-boundary";
import { hoursUntil } from "@/features/shared/lib/status-semantics";
import { ApiError } from "@/lib/api-client";
import { fetchMyCVs } from "@/lib/candidate-client";
import {
  fetchSavedJobs,
  submitJobApplication,
  unsaveJob,
} from "@/lib/jobs-client";
import type { JobSummary } from "@/types/portal";

function SavedJobsContent() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [hideExpired, setHideExpired] = useState(false);
  const [applyTarget, setApplyTarget] = useState<JobSummary | null>(null);
  const [selectedCvId, setSelectedCvId] = useState<string>("");
  const [coverLetter, setCoverLetter] = useState("");

  const savedQuery = useSuspenseQuery({
    queryKey: ["saved-jobs"],
    queryFn: () => fetchSavedJobs(),
  });

  const cvsQuery = useSuspenseQuery({
    queryKey: ["candidate-cvs"],
    queryFn: () => fetchMyCVs(),
  });

  const verifiedCvs = cvsQuery.data.filter(
    (cv) => cv.upload_status === "VERIFIED"
  );
  const defaultCv =
    verifiedCvs.find((cv) => cv.is_default) ?? verifiedCvs[0] ?? null;

  const removeMutation = useMutation({
    mutationFn: (jobId: string) => unsaveJob(jobId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["saved-jobs"] });
      toast.success("Removed from saved jobs");
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Failed to remove");
    },
  });

  const applyMutation = useMutation({
    mutationFn: (payload: {
      job_id: string;
      cv_id: string;
      cover_letter?: string;
    }) => submitJobApplication(payload),
    onSuccess: () => {
      setApplyTarget(null);
      setCoverLetter("");
      void queryClient.invalidateQueries({ queryKey: ["my-applications"] });
      void queryClient.invalidateQueries({
        queryKey: ["candidate-applications"],
      });
      toast.success("Application submitted");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to submit application"
      );
    },
  });

  const jobs = savedQuery.data.items.filter((job) => {
    const hrs = hoursUntil(job.expires_at);
    const isExpired =
      job.status === "EXPIRED" || (hrs !== null && hrs <= 0);
    if (hideExpired && isExpired) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      job.title.toLowerCase().includes(q) ||
      job.company.name.toLowerCase().includes(q)
    );
  });

  function openApplyModal(job: JobSummary) {
    setApplyTarget(job);
    setSelectedCvId(defaultCv?.id ?? "");
    setCoverLetter("");
  }

  return (
    <div className="space-y-4">
      <TriageFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search saved jobs or companies..."
        rightSlot={
          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <Switch checked={hideExpired} onCheckedChange={setHideExpired} />
            <span>Hide expired</span>
          </label>
        }
      />

      {jobs.length === 0 ? (
        <EmptyState
          icon={BookmarkIcon}
          title="No saved jobs to show"
          description="Bookmark open roles from the job board to track deadlines and apply with one click."
          action={
            <Button asChild>
              <Link href="/jobs">Explore Open Roles</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {jobs.map((job) => {
            const hrs = hoursUntil(job.expires_at);
            const isExpired =
              job.status === "EXPIRED" || (hrs !== null && hrs <= 0);
            const isExpiringSoon = !isExpired && hrs !== null && hrs <= 48;

            return (
              <Card
                key={job.id}
                className="flex flex-col justify-between border-border bg-card"
              >
                <CardContent className="space-y-3 py-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link
                        href={`/jobs/${job.slug}`}
                        className="text-sm font-semibold text-foreground hover:text-primary hover:underline"
                      >
                        {job.title}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {job.company.name}
                      </p>
                    </div>
                    {isExpired ? (
                      <StatusBadge label="Expired" tone="danger" />
                    ) : isExpiringSoon ? (
                      <StatusBadge
                        label={`Expiring in ${Math.max(1, Math.round(hrs!))}h`}
                        tone="danger"
                      />
                    ) : (
                      <StatusBadge label={job.work_mode} tone="neutral" />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {job.location ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPinIcon className="size-3.5" />
                        {job.location}
                      </span>
                    ) : null}
                    <span className="inline-flex items-center gap-1">
                      <BriefcaseIcon className="size-3.5" />
                      {job.job_type.replace("_", " ")}
                    </span>
                    {job.is_salary_visible &&
                    (job.salary_min || job.salary_max) ? (
                      <span>
                        {job.salary_currency ?? "NPR"}{" "}
                        {job.salary_min?.toLocaleString() ?? "0"} –{" "}
                        {job.salary_max?.toLocaleString() ?? "Open"}
                      </span>
                    ) : null}
                    {job.expires_at && !isExpired ? (
                      <span className="inline-flex items-center gap-1">
                        <ClockIcon className="size-3.5" />
                        Closes{" "}
                        {new Date(job.expires_at).toLocaleDateString()}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2 border-t border-border/60 pt-3">
                    <Button
                      size="sm"
                      className="flex-1"
                      disabled={isExpired}
                      onClick={() => openApplyModal(job)}
                    >
                      {isExpired ? "Closed" : "1-Click Apply"}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={removeMutation.isPending}
                      onClick={() => removeMutation.mutate(job.id)}
                    >
                      <Trash2Icon className="size-3.5" />
                      Unsave
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* 1-Click Apply Modal */}
      <Dialog
        open={Boolean(applyTarget)}
        onOpenChange={(open) => {
          if (!open) setApplyTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Apply to {applyTarget?.title}</DialogTitle>
            <DialogDescription>
              {applyTarget?.company.name} · Select your verified PDF CV to submit.
            </DialogDescription>
          </DialogHeader>
          {verifiedCvs.length === 0 ? (
            <div className="space-y-3 py-2 text-sm text-muted-foreground">
              <p>You need at least one verified PDF CV before applying.</p>
              <Button asChild size="sm">
                <Link href="/dashboard/cvs">Upload PDF CV</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="quick-apply-cv">Resume / CV</Label>
                <select
                  id="quick-apply-cv"
                  value={selectedCvId}
                  onChange={(e) => setSelectedCvId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  {verifiedCvs.map((cv) => (
                    <option key={cv.id} value={cv.id}>
                      {cv.title} (v{cv.version_number})
                      {cv.is_default ? " — Default" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quick-apply-note">Cover Note (optional)</Label>
                <textarea
                  id="quick-apply-note"
                  rows={3}
                  value={coverLetter}
                  onChange={(e) => setCoverLetter(e.target.value)}
                  placeholder="Optional note to the hiring team..."
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setApplyTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={!selectedCvId || applyMutation.isPending}
                  onClick={() => {
                    if (applyTarget && selectedCvId) {
                      applyMutation.mutate({
                        job_id: applyTarget.id,
                        cv_id: selectedCvId,
                        cover_letter: coverLetter.trim() || undefined,
                      });
                    }
                  }}
                >
                  Submit Application
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SavedJobsSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-12 w-full rounded-xl" />
      <div className="grid gap-4 sm:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-40 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export function CandidateSavedJobsView() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;

  return (
    <CandidateShell
      title="Saved Jobs"
      description="Bookmarked roles with deadline alerts and 1-click apply."
    >
      <WidgetBoundary
        fallback={<SavedJobsSkeleton />}
        errorTitle="Unable to load saved jobs"
      >
        <SavedJobsContent />
      </WidgetBoundary>
    </CandidateShell>
  );
}
