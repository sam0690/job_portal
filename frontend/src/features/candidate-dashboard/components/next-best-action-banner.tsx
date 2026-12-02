"use client";

import Link from "next/link";
import {
  ArrowRightIcon,
  BookOpenIcon,
  ClockIcon,
  FileUpIcon,
  MailWarningIcon,
  SparklesIcon,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  getActiveEnrollments,
  getExpiringSoonJobs,
  getVerifiedCvs,
  useCandidateCVsSuspense,
  useMyEnrollmentsSuspense,
  useSavedJobsSuspense,
} from "@/features/candidate-dashboard/hooks/use-candidate-dashboard";
import { hoursUntil } from "@/features/shared/lib/status-semantics";

interface NextBestActionBannerProps {
  onOpenCvUpload: () => void;
}

export function NextBestActionBanner({
  onOpenCvUpload,
}: NextBestActionBannerProps) {
  const { user } = useAuth();
  const cvsQuery = useCandidateCVsSuspense();
  const savedJobsQuery = useSavedJobsSuspense();
  const enrollmentsQuery = useMyEnrollmentsSuspense();

  const verifiedCvs = getVerifiedCvs(cvsQuery.data);
  const expiringJobs = getExpiringSoonJobs(savedJobsQuery.data.items);
  const activeCourses = getActiveEnrollments(enrollmentsQuery.data);

  if (user && !user.email_verified_at) {
    return (
      <Card className="border-amber-700/25 bg-amber-50/60 dark:border-amber-800/60 dark:bg-amber-950/30">
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-amber-700/20 bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">
              <MailWarningIcon className="size-4" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">
                Verify your email to unlock job applications
              </p>
              <p className="text-xs text-muted-foreground">
                Check {user.email} for your verification link before submitting an application.
              </p>
            </div>
          </div>
          <Button asChild size="sm">
            <Link href="/dashboard/privacy">
              Account Settings
              <ArrowRightIcon className="size-3.5" />
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (verifiedCvs.length === 0) {
    return (
      <Card className="border-border bg-card">
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-primary">
              <FileUpIcon className="size-4" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">
                Upload a PDF CV to unlock 1-click apply
              </p>
              <p className="text-xs text-muted-foreground">
                Store a default PDF resume in your private vault to apply to roles in seconds.
              </p>
            </div>
          </div>
          <Button size="sm" onClick={onOpenCvUpload}>
            Upload PDF CV
            <ArrowRightIcon className="size-3.5" />
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (expiringJobs.length > 0) {
    const urgent = expiringJobs[0];
    const hoursLeft = Math.max(1, Math.round(hoursUntil(urgent.expires_at) ?? 24));
    return (
      <Card className="border-rose-700/25 bg-rose-50/50 dark:border-rose-800/60 dark:bg-rose-950/25">
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-rose-700/20 bg-rose-100 text-rose-900 dark:bg-rose-900/50 dark:text-rose-200">
              <ClockIcon className="size-4" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">
                Saved job expiring in {hoursLeft}h: {urgent.title}
              </p>
              <p className="text-xs text-muted-foreground">
                {urgent.company.name} · Submit your application before the deadline closes.
              </p>
            </div>
          </div>
          <Button asChild size="sm">
            <Link href={`/jobs/${urgent.slug}`}>
              Apply Now
              <ArrowRightIcon className="size-3.5" />
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (activeCourses.length > 0) {
    const nextCourse = activeCourses[0];
    return (
      <Card className="border-border bg-card">
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-primary">
              <BookOpenIcon className="size-4" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">
                Resume {nextCourse.course_title} ({nextCourse.progress_percent}% complete)
              </p>
              <p className="text-xs text-muted-foreground">
                Pick up right where you left off with {nextCourse.instructor_name}.
              </p>
            </div>
          </div>
          <Button asChild size="sm">
            <Link href={`/dashboard/courses/${nextCourse.course_slug}/learn`}>
              Resume Lesson
              <ArrowRightIcon className="size-3.5" />
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border bg-card">
      <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-primary">
            <SparklesIcon className="size-4" />
          </div>
          <div>
            <p className="text-sm font-medium text-foreground">
              Your career hub is ready
            </p>
            <p className="text-xs text-muted-foreground">
              Browse newly published roles or sharpen your skills with a guided course.
            </p>
          </div>
        </div>
        <Button asChild size="sm">
          <Link href="/jobs">
            Browse Open Jobs
            <ArrowRightIcon className="size-3.5" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
