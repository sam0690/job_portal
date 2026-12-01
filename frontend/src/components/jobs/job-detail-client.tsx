"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  BookmarkCheckIcon,
  BookmarkIcon,
  BriefcaseIcon,
  Building2Icon,
  MapPinIcon,
} from "lucide-react";
import { toast } from "sonner";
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
import { ApiError } from "@/lib/api-client";
import { fetchMyCVs } from "@/lib/candidate-client";
import {
  recordJobView,
  saveJob,
  submitJobApplication,
  unsaveJob,
} from "@/lib/jobs-client";
import type { JobDetail } from "@/types/portal";

export function JobDetailClient({ job }: { job: JobDetail }) {
  const { user, isAuthenticated } = useAuth();
  const [selectedCvId, setSelectedCvId] = useState("");
  const [coverLetter, setCoverLetter] = useState("");
  const [isSaved, setIsSaved] = useState(Boolean(job.is_saved));

  useEffect(() => {
    void recordJobView(job.slug).catch(() => undefined);
  }, [job.slug]);

  const cvsQuery = useQuery({
    queryKey: ["candidate-cvs"],
    queryFn: () => fetchMyCVs(),
    enabled: isAuthenticated,
  });

  const toggleSaveMutation = useMutation({
    mutationFn: async () => {
      if (isSaved) {
        await unsaveJob(job.id);
        return false;
      }
      await saveJob(job.id);
      return true;
    },
    onSuccess: (nextSaved) => {
      setIsSaved(nextSaved);
      toast.success(
        nextSaved ? "Job saved to your bookmarks" : "Removed from saved jobs"
      );
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : "Unable to update bookmark"),
  });

  const applyMutation = useMutation({
    mutationFn: (payload: {
      job_id: string;
      cv_id: string;
      cover_letter?: string;
    }) => submitJobApplication(payload),
    onSuccess: () => {
      setCoverLetter("");
      toast.success("Application submitted");
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError ? err.message : "Unable to submit application"
      ),
  });

  const verifiedCvs =
    cvsQuery.data?.filter((cv) => cv.upload_status === "VERIFIED") ?? [];
  const effectiveCvId =
    selectedCvId ||
    verifiedCvs.find((cv) => cv.is_default)?.id ||
    verifiedCvs[0]?.id ||
    "";

  const isExpired = job.status === "EXPIRED";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-10 sm:px-6">
      <Link
        href="/jobs"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden="true" />
        Back to jobs
      </Link>

      {isExpired ? (
        <div
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
        >
          This vacancy is closed and no longer accepting applications. Browse{" "}
          <Link href="/jobs" className="font-medium underline">
            active roles
          </Link>{" "}
          for similar opportunities.
        </div>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-6">
        <div className="flex items-start gap-4">
          {job.company.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={job.company.logo_url}
              alt={`${job.company.name} logo`}
              className="size-14 rounded-lg border bg-card object-contain p-1"
            />
          ) : null}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">
                {job.title}
              </h1>
              {job.is_featured ? (
                <StatusBadge label="Featured" tone="info" />
              ) : null}
              {isExpired ? (
                <StatusBadge label="Closed" tone="neutral" />
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <Link
                href={`/companies/${job.company.slug}`}
                className="inline-flex items-center gap-1 hover:text-foreground hover:underline"
              >
                <Building2Icon className="size-4" aria-hidden="true" />
                {job.company.name}
              </Link>
              {job.location ? (
                <span className="inline-flex items-center gap-1">
                  <MapPinIcon className="size-4" aria-hidden="true" />
                  {job.location}
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1">
                <BriefcaseIcon className="size-4" aria-hidden="true" />
                {job.job_type} · {job.work_mode} · {job.experience_level}
              </span>
            </div>
            {job.is_salary_visible &&
            (job.salary_min !== null || job.salary_max !== null) ? (
              <p className="text-sm font-medium text-foreground">
                {job.salary_currency ?? "NPR"}{" "}
                {job.salary_min?.toLocaleString() ?? ""} –{" "}
                {job.salary_max?.toLocaleString() ?? ""}
              </p>
            ) : null}
          </div>
        </div>

        {isAuthenticated && !isExpired ? (
          <Button
            variant="outline"
            size="sm"
            disabled={toggleSaveMutation.isPending}
            onClick={() => toggleSaveMutation.mutate()}
          >
            {isSaved ? (
              <BookmarkCheckIcon className="mr-1.5 size-4" aria-hidden="true" />
            ) : (
              <BookmarkIcon className="mr-1.5 size-4" aria-hidden="true" />
            )}
            {isSaved ? "Saved" : "Save Job"}
          </Button>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Role Description</CardTitle>
            </CardHeader>
            <CardContent>
              <div
                className="prose prose-sm dark:prose-invert max-w-none"
                dangerouslySetInnerHTML={{ __html: job.description_html }}
              />
            </CardContent>
          </Card>

          {job.responsibilities_html ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Responsibilities</CardTitle>
              </CardHeader>
              <CardContent>
                <div
                  className="prose prose-sm dark:prose-invert max-w-none"
                  dangerouslySetInnerHTML={{ __html: job.responsibilities_html }}
                />
              </CardContent>
            </Card>
          ) : null}

          {job.requirements_html ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Requirements</CardTitle>
              </CardHeader>
              <CardContent>
                <div
                  className="prose prose-sm dark:prose-invert max-w-none"
                  dangerouslySetInnerHTML={{ __html: job.requirements_html }}
                />
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="flex flex-col gap-4">
          {job.skills.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Required Skills</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-1.5">
                {job.skills.map((skill) => (
                  <span
                    key={skill}
                    className="rounded-full border bg-muted/50 px-2.5 py-0.5 text-xs"
                  >
                    {skill}
                  </span>
                ))}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Apply for this role</CardTitle>
              <CardDescription>
                Submit your verified CV directly to our hiring team.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {isExpired ? (
                <p className="text-sm text-muted-foreground">
                  Applications are closed for this posting.
                </p>
              ) : !isAuthenticated ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-muted-foreground">
                    Sign in to apply with your candidate profile and CV.
                  </p>
                  <Button asChild>
                    <Link href={`/login?next=/jobs/${job.slug}`}>
                      Sign in to Apply
                    </Link>
                  </Button>
                </div>
              ) : !user?.email_verified_at ? (
                <p className="text-sm text-amber-700 dark:text-amber-300">
                  Please verify your email address before submitting an
                  application.
                </p>
              ) : verifiedCvs.length === 0 ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-muted-foreground">
                    You need at least one verified PDF CV before applying.
                  </p>
                  <Button asChild variant="outline">
                    <Link href="/dashboard/cvs">Upload CV</Link>
                  </Button>
                </div>
              ) : (
                <form
                  className="flex flex-col gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!effectiveCvId) return;
                    applyMutation.mutate({
                      job_id: job.id,
                      cv_id: effectiveCvId,
                      cover_letter: coverLetter.trim() || undefined,
                    });
                  }}
                >
                  <label className="flex flex-col gap-1 text-xs font-medium">
                    Select CV
                    <select
                      value={effectiveCvId}
                      onChange={(e) => setSelectedCvId(e.target.value)}
                      className="h-9 rounded-md border border-input bg-background px-2 text-sm font-normal"
                    >
                      {verifiedCvs.map((cv) => (
                        <option key={cv.id} value={cv.id}>
                          {cv.title} (v{cv.version_number})
                          {cv.is_default ? " · Default" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium">
                    Cover Letter (optional)
                    <textarea
                      rows={4}
                      value={coverLetter}
                      onChange={(e) => setCoverLetter(e.target.value)}
                      placeholder="Briefly share why you are a strong fit..."
                      className="rounded-md border border-input bg-background p-2 text-sm font-normal"
                    />
                  </label>
                  <Button type="submit" disabled={applyMutation.isPending}>
                    {applyMutation.isPending
                      ? "Submitting..."
                      : "Submit Application"}
                  </Button>
                  {applyMutation.isSuccess ? (
                    <p className="text-xs text-emerald-700 dark:text-emerald-300">
                      Submitted!{" "}
                      <Link
                        href="/dashboard/applications"
                        className="font-medium underline"
                      >
                        Track your application
                      </Link>
                      .
                    </p>
                  ) : null}
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
