"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, GraduationCapIcon, LockIcon, PlayCircleIcon } from "lucide-react";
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
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { ApiError } from "@/lib/api-client";
import { enrollInFreeCourse, fetchPublicCourseBySlug } from "@/lib/courses-client";
import { isServiceUnavailableError } from "@/lib/jobs-client";

export default function CourseDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const { user } = useAuth();

  const courseQuery = useQuery({
    queryKey: ["public-course", slug],
    queryFn: () => fetchPublicCourseBySlug(slug),
    retry: false,
  });

  const enrollMutation = useMutation({
    mutationFn: (courseId: string) => enrollInFreeCourse(courseId),
    onSuccess: () => toast.success("Enrolled in course"),
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : "Unable to enroll"),
  });

  if (courseQuery.isLoading) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6">
        <CardListSkeleton count={3} />
      </div>
    );
  }

  if (courseQuery.isError) {
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-10 sm:px-6">
        <Link
          href="/courses"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" aria-hidden="true" />
          Back to courses
        </Link>
        {isServiceUnavailableError(courseQuery.error) ? (
          <EmptyState
            icon={GraduationCapIcon}
            title="Course details unavailable"
            description="This course could not be loaded because the courses API is unavailable or the course does not exist."
            action={
              <Button asChild variant="outline">
                <Link href="/courses">Browse catalog</Link>
              </Button>
            }
          />
        ) : (
          <ErrorBanner
            message="Failed to load course details."
            onRetry={() => courseQuery.refetch()}
          />
        )}
      </div>
    );
  }

  const course = courseQuery.data!;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-10 sm:px-6">
      <Link
        href="/courses"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden="true" />
        Back to courses
      </Link>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <StatusBadge
                  label={
                    course.is_free
                      ? "Free Course"
                      : `NPR ${course.price_npr.toLocaleString()}`
                  }
                  tone={course.is_free ? "success" : "info"}
                />
                {course.level ? <StatusBadge label={course.level} /> : null}
              </div>
              <CardTitle className="pt-2 text-2xl">{course.title}</CardTitle>
              {course.subtitle ? (
                <CardDescription>{course.subtitle}</CardDescription>
              ) : null}
            </CardHeader>
            <CardContent className="prose prose-sm max-w-none text-foreground">
              <div
                dangerouslySetInnerHTML={{ __html: course.description_html }}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Curriculum</CardTitle>
              <CardDescription>
                {course.modules.length} module(s) · {course.lessons_count}{" "}
                lesson(s)
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {course.modules.map((mod) => (
                <div key={mod.id} className="rounded-md border p-4">
                  <h3 className="font-medium">{mod.title}</h3>
                  <ul className="mt-2 flex flex-col gap-1.5 text-sm text-muted-foreground">
                    {mod.lessons.map((lesson) => (
                      <li
                        key={lesson.id}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="inline-flex items-center gap-2">
                          {lesson.is_preview ? (
                            <PlayCircleIcon
                              className="size-4 text-primary"
                              aria-hidden="true"
                            />
                          ) : (
                            <LockIcon className="size-4" aria-hidden="true" />
                          )}
                          {lesson.title}
                        </span>
                        {lesson.is_preview ? (
                          <StatusBadge label="Preview" tone="info" />
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div>
          <Card>
            <CardHeader>
              <CardTitle>Enrollment</CardTitle>
              <CardDescription>
                {course.is_free
                  ? "Enroll for free to track lessons and download materials."
                  : `One-time enrollment fee: NPR ${course.price_npr.toLocaleString()}`}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {!user ? (
                <Button asChild>
                  <Link href={`/login?next=${encodeURIComponent(`/courses/${slug}`)}`}>
                    Sign in to Enroll
                  </Link>
                </Button>
              ) : course.is_free ? (
                <Button
                  disabled={enrollMutation.isPending}
                  onClick={() => enrollMutation.mutate(course.id)}
                >
                  {enrollMutation.isPending ? "Enrolling..." : "Enroll for Free"}
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Paid checkout will be enabled when payment gateway endpoints are active.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
