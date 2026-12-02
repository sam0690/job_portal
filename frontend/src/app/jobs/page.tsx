"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BriefcaseIcon } from "lucide-react";
import { JobCard } from "@/components/jobs/job-card";
import { JobSearchBar } from "@/components/jobs/job-search-bar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import {
  fetchJobCategories,
  fetchPublicJobs,
  isServiceUnavailableError,
} from "@/lib/jobs-client";

function JobsDirectoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const q = searchParams.get("q") ?? "";
  const location = searchParams.get("location") ?? "";
  const workMode = searchParams.get("work_mode") ?? "";
  const jobType = searchParams.get("job_type") ?? "";
  const experienceLevel = searchParams.get("experience_level") ?? "";
  const category = searchParams.get("category") ?? "";
  const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);

  const categoriesQuery = useQuery({
    queryKey: ["job-categories"],
    queryFn: () => fetchJobCategories(),
    retry: false,
  });

  const jobsQuery = useQuery({
    queryKey: [
      "public-jobs",
      { q, location, workMode, jobType, experienceLevel, category, page },
    ],
    queryFn: ({ signal }) =>
      fetchPublicJobs(
        {
          q: q || undefined,
          location: location || undefined,
          work_mode: workMode || undefined,
          job_type: jobType || undefined,
          experience_level: experienceLevel || undefined,
          category: category || undefined,
          page,
          page_size: 15,
        },
        { signal }
      ),
    placeholderData: keepPreviousData,
    retry: false,
  });

  function updateParams(
    updates: Record<string, string>,
    options: { replace?: boolean } = {}
  ) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, val] of Object.entries(updates)) {
      if (val) {
        next.set(key, val);
      } else {
        next.delete(key);
      }
    }
    if (!("page" in updates)) {
      next.delete("page");
    }
    const url = `/jobs${next.toString() ? `?${next.toString()}` : ""}`;
    if (options.replace) {
      router.replace(url, { scroll: false });
    } else {
      router.push(url);
    }
  }

  function clearFilters() {
    router.replace("/jobs", { scroll: false });
  }

  const hasFilters = Boolean(
    q || location || workMode || jobType || experienceLevel || category
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 sm:py-12">
      <PageHeader
        eyebrow="Verified Directory"
        title="Job Opportunities"
        description="Search verified roles curated and managed by TechSphere."
      />

      <JobSearchBar
        live
        isLoading={jobsQuery.isFetching}
        initialQuery={q}
        initialLocation={location}
        onSearch={(vals) =>
          updateParams(
            { q: vals.q, location: vals.location },
            { replace: true }
          )
        }
      />

      <div className="flex flex-wrap items-center gap-2.5">
        <select
          aria-label="Filter by work mode"
          value={workMode}
          onChange={(e) => updateParams({ work_mode: e.target.value })}
          className="h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground transition-colors hover:border-primary/40"
        >
          <option value="">All Work Modes</option>
          <option value="ONSITE">On-site</option>
          <option value="REMOTE">Remote</option>
          <option value="HYBRID">Hybrid</option>
        </select>

        <select
          aria-label="Filter by job type"
          value={jobType}
          onChange={(e) => updateParams({ job_type: e.target.value })}
          className="h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground transition-colors hover:border-primary/40"
        >
          <option value="">All Job Types</option>
          <option value="FULL_TIME">Full-time</option>
          <option value="PART_TIME">Part-time</option>
          <option value="CONTRACT">Contract</option>
          <option value="INTERNSHIP">Internship</option>
          <option value="FREELANCE">Freelance</option>
        </select>

        <select
          aria-label="Filter by experience level"
          value={experienceLevel}
          onChange={(e) => updateParams({ experience_level: e.target.value })}
          className="h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground transition-colors hover:border-primary/40"
        >
          <option value="">All Experience Levels</option>
          <option value="ENTRY">Entry Level</option>
          <option value="MID">Mid Level</option>
          <option value="SENIOR">Senior</option>
          <option value="LEAD">Lead / Principal</option>
        </select>

        {(categoriesQuery.data ?? []).length > 0 ? (
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => updateParams({ category: e.target.value })}
            className="h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground transition-colors hover:border-primary/40"
          >
            <option value="">All Categories</option>
            {categoriesQuery.data?.map((cat) => (
              <option key={cat.id} value={cat.slug}>
                {cat.name}
              </option>
            ))}
          </select>
        ) : null}

        {hasFilters ? (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        ) : null}
      </div>

      {jobsQuery.isLoading ? (
        <CardListSkeleton count={4} />
      ) : jobsQuery.isError ? (
        isServiceUnavailableError(jobsQuery.error) ? (
          <EmptyState
            icon={BriefcaseIcon}
            title="Job listings service is not available yet"
            description="The jobs directory API (/api/v1/jobs) is not enabled on this backend environment yet. You can still prepare your candidate profile and upload your CV in the meantime."
            action={
              <Button variant="outline" onClick={() => jobsQuery.refetch()}>
                Check again
              </Button>
            }
          />
        ) : (
          <ErrorBanner
            message="Failed to load job listings. Please try again."
            onRetry={() => jobsQuery.refetch()}
          />
        )
      ) : (jobsQuery.data?.items ?? []).length === 0 ? (
        <EmptyState
          icon={BriefcaseIcon}
          title="No matching jobs found"
          description={
            hasFilters
              ? "Try broadening your search keywords or clearing active filters."
              : "There are no published vacancies at the moment. Check back soon."
          }
          action={
            hasFilters ? (
              <Button variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="font-mono text-xs text-muted-foreground tabular-nums">
            Showing {jobsQuery.data?.items.length} of{" "}
            {jobsQuery.data?.meta.total_items} open role(s)
          </div>
          <div
            className={`flex flex-col gap-3 transition-opacity ${
              jobsQuery.isPlaceholderData ? "opacity-60" : "opacity-100"
            }`}
          >
            {jobsQuery.data?.items.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
          {jobsQuery.data && jobsQuery.data.meta.total_pages > 1 ? (
            <div className="flex items-center justify-between border-t border-border pt-5">
              <Button
                variant="outline"
                size="sm"
                disabled={!jobsQuery.data.meta.has_prev}
                onClick={() => updateParams({ page: String(page - 1) })}
              >
                Previous
              </Button>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                Page {jobsQuery.data.meta.page} of{" "}
                {jobsQuery.data.meta.total_pages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={!jobsQuery.data.meta.has_next}
                onClick={() => updateParams({ page: String(page + 1) })}
              >
                Next
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

export default function JobsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
          <CardListSkeleton count={4} />
        </div>
      }
    >
      <JobsDirectoryContent />
    </Suspense>
  );
}
