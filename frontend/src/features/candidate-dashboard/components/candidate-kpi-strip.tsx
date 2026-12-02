"use client";

import Link from "next/link";
import {
  BookmarkIcon,
  BriefcaseIcon,
  CheckCircle2Icon,
  GraduationCapIcon,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  getActiveEnrollments,
  getExpiringSoonJobs,
  isActiveApplication,
  isShortlistedOrInterview,
  useCandidateApplicationsSuspense,
  useMyEnrollmentsSuspense,
  useSavedJobsSuspense,
  type CandidatePipelineFilter,
} from "@/features/candidate-dashboard/hooks/use-candidate-dashboard";
import { cn } from "@/lib/utils";

interface CandidateKpiStripProps {
  activeFilter: CandidatePipelineFilter;
  onSelectFilter: (filter: CandidatePipelineFilter) => void;
}

export function CandidateKpiStrip({
  activeFilter,
  onSelectFilter,
}: CandidateKpiStripProps) {
  const appsQuery = useCandidateApplicationsSuspense();
  const savedQuery = useSavedJobsSuspense();
  const enrollmentsQuery = useMyEnrollmentsSuspense();

  const apps = appsQuery.data.items;
  const activeCount = apps.filter(isActiveApplication).length;
  const shortlistedCount = apps.filter(isShortlistedOrInterview).length;
  const savedCount = savedQuery.data.meta.total_items;
  const expiringCount = getExpiringSoonJobs(savedQuery.data.items).length;
  const coursesInProgress = getActiveEnrollments(enrollmentsQuery.data).length;

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <button
        type="button"
        onClick={() =>
          onSelectFilter(
            activeFilter === "active_apps" ? "all" : "active_apps"
          )
        }
        className="text-left"
      >
        <Card
          className={cn(
            "h-full border-border bg-card transition-colors hover:border-primary/40",
            activeFilter === "active_apps" && "border-primary ring-1 ring-primary/30"
          )}
        >
          <CardContent className="flex flex-col gap-1.5 py-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Active Applications</span>
              <BriefcaseIcon className="size-3.5 text-muted-foreground" />
            </div>
            <div className="text-2xl font-semibold tracking-tight text-foreground">
              {activeCount}
            </div>
            <p className="text-xs text-muted-foreground">
              {activeFilter === "active_apps"
                ? "Filtering pipeline · Click to clear"
                : "Click to filter active"}
            </p>
          </CardContent>
        </Card>
      </button>

      <button
        type="button"
        onClick={() =>
          onSelectFilter(
            activeFilter === "shortlisted" ? "all" : "shortlisted"
          )
        }
        className="text-left"
      >
        <Card
          className={cn(
            "h-full border-border bg-card transition-colors hover:border-primary/40",
            activeFilter === "shortlisted" && "border-primary ring-1 ring-primary/30"
          )}
        >
          <CardContent className="flex flex-col gap-1.5 py-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Shortlisted / Interviews</span>
              <CheckCircle2Icon className="size-3.5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="text-2xl font-semibold tracking-tight text-foreground">
              {shortlistedCount}
            </div>
            <p className="text-xs text-muted-foreground">
              {activeFilter === "shortlisted"
                ? "Filtering pipeline · Click to clear"
                : "Click to filter shortlisted"}
            </p>
          </CardContent>
        </Card>
      </button>

      <Link href="/dashboard/saved-jobs" className="block">
        <Card className="h-full border-border bg-card transition-colors hover:border-primary/40">
          <CardContent className="flex flex-col gap-1.5 py-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Saved Jobs</span>
              <BookmarkIcon className="size-3.5 text-muted-foreground" />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-semibold tracking-tight text-foreground">
                {savedCount}
              </span>
              {expiringCount > 0 ? (
                <StatusBadge
                  label={`${expiringCount} expiring <48h`}
                  tone="danger"
                />
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              View saved roles &rarr;
            </p>
          </CardContent>
        </Card>
      </Link>

      <Link href="/dashboard/courses" className="block">
        <Card className="h-full border-border bg-card transition-colors hover:border-primary/40">
          <CardContent className="flex flex-col gap-1.5 py-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Courses in Progress</span>
              <GraduationCapIcon className="size-3.5 text-muted-foreground" />
            </div>
            <div className="text-2xl font-semibold tracking-tight text-foreground">
              {coursesInProgress}
            </div>
            <p className="text-xs text-muted-foreground">
              Open learning hub &rarr;
            </p>
          </CardContent>
        </Card>
      </Link>
    </div>
  );
}
