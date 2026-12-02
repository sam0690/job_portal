"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, BookOpenIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  useMyEnrollmentsSuspense,
  useRecommendedCoursesSuspense,
} from "@/features/candidate-dashboard/hooks/use-candidate-dashboard";

const DISMISS_KEY = "job_portal_dismiss_course_rec_strip";

export function ContinueLearningSection() {
  const enrollmentsQuery = useMyEnrollmentsSuspense();
  const recommendedQuery = useRecommendedCoursesSuspense();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(DISMISS_KEY) === "1";
  });

  const enrollments = enrollmentsQuery.data.filter(
    (e) => e.status === "ACTIVE"
  );

  if (enrollments.length === 0) {
    if (dismissed) return null;
    const suggestions = recommendedQuery.data.items.slice(0, 2);
    return (
      <Card className="border-border bg-card">
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-primary">
              <BookOpenIcon className="size-4" />
            </div>
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-foreground">
                Build job-ready skills with guided courses
              </p>
              <p className="text-xs text-muted-foreground">
                {suggestions.length > 0
                  ? `Popular now: ${suggestions.map((c) => c.title).join(" · ")}`
                  : "Explore free and paid courses tailored to local hiring demand."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-center">
            <Button variant="outline" size="sm" asChild>
              <Link href="/courses">
                Explore Courses
                <ArrowRightIcon className="size-3.5" />
              </Link>
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Dismiss course recommendations"
              onClick={() => {
                setDismissed(true);
                window.localStorage.setItem(DISMISS_KEY, "1");
              }}
            >
              <XIcon className="size-3.5" />
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border bg-card">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle>Continue Learning</CardTitle>
            <CardDescription>
              Jump directly back into your active lessons.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link href="/dashboard/courses">
              All Courses
              <ArrowRightIcon className="size-3.5" />
            </Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        {enrollments.slice(0, 4).map((enrollment) => (
          <div
            key={enrollment.id}
            className="flex flex-col justify-between gap-3 rounded-lg border border-border p-3.5"
          >
            <div className="space-y-1">
              <div className="flex items-start justify-between gap-2">
                <p className="line-clamp-1 text-sm font-medium text-foreground">
                  {enrollment.course_title}
                </p>
                <StatusBadge
                  label={
                    enrollment.progress_percent >= 100
                      ? "Completed"
                      : "Enrolled"
                  }
                  tone="success"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {enrollment.instructor_name} · {enrollment.lessons_count} lessons
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Progress</span>
                <span className="font-medium text-foreground">
                  {enrollment.progress_percent}%
                </span>
              </div>
              <Progress value={enrollment.progress_percent} className="h-1.5" />
              <Button size="sm" className="w-full" asChild>
                <Link
                  href={`/dashboard/courses/${enrollment.course_slug}/learn`}
                >
                  {enrollment.progress_percent > 0
                    ? "Resume Last Lesson"
                    : "Start Course"}
                  <ArrowRightIcon className="size-3.5" />
                </Link>
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
