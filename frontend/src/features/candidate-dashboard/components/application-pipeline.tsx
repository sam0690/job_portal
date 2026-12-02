"use client";

import Link from "next/link";
import { ArrowRightIcon, CheckIcon, FileTextIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { OnboardingChecklist } from "@/features/candidate-dashboard/components/onboarding-checklist";
import {
  isActiveApplication,
  isShortlistedOrInterview,
  useCandidateApplicationsSuspense,
  useCandidateCVsSuspense,
  type CandidatePipelineFilter,
} from "@/features/candidate-dashboard/hooks/use-candidate-dashboard";
import {
  formatRelativeTime,
  getApplicationStatusMeta,
} from "@/features/shared/lib/status-semantics";
import { cn } from "@/lib/utils";
import type { ApplicationStatus } from "@/types/portal";

const PIPELINE_STAGES = [
  "Applied",
  "Under Review",
  "Shortlisted",
  "Hired",
] as const;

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

interface ApplicationPipelineProps {
  activeFilter: CandidatePipelineFilter;
  onClearFilter: () => void;
  onOpenCvUpload: () => void;
}

export function ApplicationPipeline({
  activeFilter,
  onClearFilter,
  onOpenCvUpload,
}: ApplicationPipelineProps) {
  const appsQuery = useCandidateApplicationsSuspense();
  const cvsQuery = useCandidateCVsSuspense();

  const allApps = appsQuery.data.items;

  if (allApps.length === 0) {
    return <OnboardingChecklist onOpenCvUpload={onOpenCvUpload} />;
  }

  const cvVersionById = new Map(
    cvsQuery.data.map((cv) => [cv.id, cv.version_number])
  );

  const filteredApps = allApps
    .filter((app) => {
      if (activeFilter === "active_apps") return isActiveApplication(app);
      if (activeFilter === "shortlisted") return isShortlistedOrInterview(app);
      return true;
    })
    .slice(0, 5);

  return (
    <Card className="border-border bg-card">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Application Pipeline</CardTitle>
            <CardDescription>
              {activeFilter === "all"
                ? "Your 5 most recent applications and current hiring stage."
                : activeFilter === "active_apps"
                  ? "Filtered: Active applications in progress."
                  : "Filtered: Shortlisted & interview stage applications."}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {activeFilter !== "all" ? (
              <Button variant="ghost" size="sm" onClick={onClearFilter}>
                <XIcon className="size-3.5" />
                Clear filter
              </Button>
            ) : null}
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/applications">
                View All
                <ArrowRightIcon className="size-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {filteredApps.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            No applications match the selected KPI filter.{" "}
            <button
              type="button"
              onClick={onClearFilter}
              className="font-medium text-primary underline underline-offset-4"
            >
              Show all applications
            </button>
          </div>
        ) : (
          filteredApps.map((app) => {
            const statusMeta = getApplicationStatusMeta(app.status);
            const stageIdx = getStageIndex(app.status);
            const isTerminalNegative =
              app.status === "REJECTED" || app.status === "WITHDRAWN";
            const cvVersion = cvVersionById.get(app.cv_id);

            return (
              <div
                key={app.id}
                className="flex flex-col gap-3 rounded-lg border border-border p-3.5 transition-colors hover:border-primary/30"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <Link
                      href={`/jobs/${app.job_slug}`}
                      className="text-sm font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {app.job_title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {app.company_name}
                    </p>
                  </div>
                  <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
                </div>

                {/* 4-stage mini stepper */}
                <div
                  aria-label="Application progress stages"
                  className="grid grid-cols-4 gap-1.5"
                >
                  {PIPELINE_STAGES.map((stage, idx) => {
                    const completed = !isTerminalNegative && stageIdx >= idx;
                    const current = !isTerminalNegative && stageIdx === idx;
                    return (
                      <div key={stage} className="flex flex-col gap-1">
                        <div
                          className={cn(
                            "h-1.5 w-full rounded-full transition-colors",
                            isTerminalNegative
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
                    Submitted:{" "}
                    <span className="font-medium text-foreground">
                      {app.cv_title}
                      {cvVersion ? ` (v${cvVersion})` : ""}
                    </span>
                  </span>
                  <span>Updated {formatRelativeTime(app.updated_at)}</span>
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
