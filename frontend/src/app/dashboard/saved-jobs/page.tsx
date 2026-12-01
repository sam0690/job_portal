"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookmarkIcon } from "lucide-react";
import { toast } from "sonner";
import { RequireAuth } from "@/components/auth/require-auth";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { JobCard } from "@/components/jobs/job-card";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { ApiError } from "@/lib/api-client";
import {
  fetchSavedJobs,
  isServiceUnavailableError,
  unsaveJob,
} from "@/lib/jobs-client";

function SavedJobsContent() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const savedQuery = useQuery({
    queryKey: ["saved-jobs"],
    queryFn: () => fetchSavedJobs(),
    enabled: isAuthenticated,
    retry: false,
  });

  const removeMutation = useMutation({
    mutationFn: (jobId: string) => unsaveJob(jobId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["saved-jobs"] });
      toast.success("Removed from saved jobs");
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : "Failed to remove"),
  });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader
        title="Saved Jobs"
        description="Bookmarked vacancies you plan to apply to."
      />
      <DashboardNav />

      {savedQuery.isLoading ? (
        <CardListSkeleton count={3} />
      ) : savedQuery.isError ? (
        isServiceUnavailableError(savedQuery.error) ? (
          <EmptyState
            icon={BookmarkIcon}
            title="Saved jobs service is not available yet"
            description="Bookmarking will become active once the jobs and bookmarks API (/api/v1/saved-jobs) is enabled on the backend."
            action={
              <Button asChild variant="outline">
                <Link href="/jobs">Browse Jobs</Link>
              </Button>
            }
          />
        ) : (
          <ErrorBanner
            message="Failed to load saved jobs."
            onRetry={() => savedQuery.refetch()}
          />
        )
      ) : (savedQuery.data?.items ?? []).length === 0 ? (
        <EmptyState
          icon={BookmarkIcon}
          title="No saved jobs yet"
          description="Save interesting vacancies from the job board to revisit them here."
          action={
            <Button asChild>
              <Link href="/jobs">Explore Open Roles</Link>
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          {savedQuery.data?.items.map((job) => (
            <div key={job.id} className="flex flex-col gap-2">
              <JobCard job={job} />
              <div className="flex justify-end">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={removeMutation.isPending}
                  onClick={() => removeMutation.mutate(job.id)}
                >
                  Remove bookmark
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SavedJobsPage() {
  return (
    <RequireAuth>
      <SavedJobsContent />
    </RequireAuth>
  );
}
