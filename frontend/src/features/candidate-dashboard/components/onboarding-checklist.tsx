"use client";

import Link from "next/link";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  CircleIcon,
  FileUpIcon,
  SearchIcon,
  UserCheckIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  getVerifiedCvs,
  useCandidateApplicationsSuspense,
  useCandidateCVsSuspense,
  useCandidateProfileSuspense,
} from "@/features/candidate-dashboard/hooks/use-candidate-dashboard";

interface OnboardingChecklistProps {
  onOpenCvUpload: () => void;
}

export function OnboardingChecklist({
  onOpenCvUpload,
}: OnboardingChecklistProps) {
  const profileQuery = useCandidateProfileSuspense();
  const cvsQuery = useCandidateCVsSuspense();
  const appsQuery = useCandidateApplicationsSuspense();

  const completeness = profileQuery.data.profile_completeness ?? 0;
  const profileDone = completeness >= 60;
  const cvDone = getVerifiedCvs(cvsQuery.data).length > 0;
  const appliedDone = appsQuery.data.meta.total_items > 0;

  const completedSteps = [profileDone, cvDone, appliedDone].filter(
    Boolean
  ).length;
  const progressPercent = Math.round((completedSteps / 3) * 100);

  return (
    <Card className="border-border bg-card">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Get Started in 3 Steps</CardTitle>
            <CardDescription>
              Complete your setup to apply to curated roles with one click.
            </CardDescription>
          </div>
          <span className="text-xs font-medium text-muted-foreground">
            {completedSteps} of 3 complete
          </span>
        </div>
        <Progress value={progressPercent} className="mt-2 h-1.5" />
      </CardHeader>
      <CardContent className="space-y-2.5">
        <div className="flex flex-col gap-3 rounded-lg border border-border p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            {profileDone ? (
              <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <CircleIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            )}
            <div>
              <p className="text-sm font-medium text-foreground">
                1. Complete Profile ({completeness}%)
              </p>
              <p className="text-xs text-muted-foreground">
                Add your headline, skills, and experience so recruiters can find you.
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" asChild className="shrink-0">
            <Link href="/dashboard/profile">
              <UserCheckIcon className="size-3.5" />
              {profileDone ? "Review Profile" : "Complete Profile"}
            </Link>
          </Button>
        </div>

        <div className="flex flex-col gap-3 rounded-lg border border-border p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            {cvDone ? (
              <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <CircleIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            )}
            <div>
              <p className="text-sm font-medium text-foreground">
                2. Upload PDF CV
              </p>
              <p className="text-xs text-muted-foreground">
                Store a private PDF resume in your vault for fast applications.
              </p>
            </div>
          </div>
          <Button
            variant={cvDone ? "outline" : "default"}
            size="sm"
            onClick={onOpenCvUpload}
            className="shrink-0"
          >
            <FileUpIcon className="size-3.5" />
            {cvDone ? "Upload New Version" : "Upload PDF CV"}
          </Button>
        </div>

        <div className="flex flex-col gap-3 rounded-lg border border-border p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            {appliedDone ? (
              <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <CircleIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            )}
            <div>
              <p className="text-sm font-medium text-foreground">
                3. Apply to Your First Job
              </p>
              <p className="text-xs text-muted-foreground">
                Explore open positions and track every stage from this hub.
              </p>
            </div>
          </div>
          <Button
            variant={cvDone && !appliedDone ? "default" : "outline"}
            size="sm"
            asChild
            className="shrink-0"
          >
            <Link href="/jobs">
              <SearchIcon className="size-3.5" />
              Browse Jobs
              <ArrowRightIcon className="size-3.5" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
