"use client";

import { use, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  CircleIcon,
  ClockIcon,
  DownloadIcon,
  FileTextIcon,
} from "lucide-react";
import { toast } from "sonner";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorBanner } from "@/components/ui/error-banner";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import {
  fetchCourseResourceDownloadUrl,
  fetchEnrolledLessonContent,
  fetchLearningCourse,
  markLessonComplete,
  unmarkLessonComplete,
} from "@/lib/courses-client";

function CoursePlayerContent({ slug }: { slug: string }) {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [downloadingResourceId, setDownloadingResourceId] = useState<string | null>(
    null
  );

  const learningQuery = useQuery({
    queryKey: ["learning-course", slug],
    queryFn: () => fetchLearningCourse(slug),
    enabled: isAuthenticated,
    retry: false,
  });

  const orderedLessons = useMemo(() => {
    const modules = learningQuery.data?.course.modules ?? [];
    return modules.flatMap((m) => m.lessons);
  }, [learningQuery.data]);

  const activeLessonId = useMemo(() => {
    if (selectedLessonId) return selectedLessonId;
    if (orderedLessons.length === 0) return null;
    const completedSet = new Set(
      learningQuery.data?.completed_lesson_ids ?? []
    );
    const firstIncomplete = orderedLessons.find((l) => !completedSet.has(l.id));
    return (firstIncomplete ?? orderedLessons[0]).id;
  }, [orderedLessons, selectedLessonId, learningQuery.data?.completed_lesson_ids]);

  const lessonQuery = useQuery({
    queryKey: ["enrolled-lesson", slug, activeLessonId],
    queryFn: () => fetchEnrolledLessonContent(slug, activeLessonId!),
    enabled: isAuthenticated && Boolean(activeLessonId),
    retry: false,
  });

  const progressMutation = useMutation({
    mutationFn: async ({
      courseId,
      lessonId,
      completed,
    }: {
      courseId: string;
      lessonId: string;
      completed: boolean;
    }) =>
      completed
        ? markLessonComplete(courseId, lessonId)
        : unmarkLessonComplete(courseId, lessonId),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["learning-course", slug] });
      queryClient.invalidateQueries({ queryKey: ["my-enrollments"] });
      toast.success(
        updated.is_completed
          ? `Lesson completed (${updated.progress_percent}% overall)`
          : `Marked incomplete (${updated.progress_percent}% overall)`
      );
    },
    onError: () => {
      toast.error("Failed to update lesson progress.");
    },
  });

  async function handleDownloadResource(courseId: string, resourceId: string) {
    setDownloadingResourceId(resourceId);
    try {
      const res = await fetchCourseResourceDownloadUrl(courseId, resourceId);
      window.open(res.download_url, "_blank", "noopener,noreferrer");
    } catch {
      toast.error("Failed to generate resource download link.");
    } finally {
      setDownloadingResourceId(null);
    }
  }

  if (learningQuery.isLoading) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        <CardListSkeleton count={3} />
      </div>
    );
  }

  if (learningQuery.isError || !learningQuery.data) {
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-10 sm:px-6">
        <ErrorBanner
          message="You do not have an active enrollment for this course, or it could not be loaded."
          onRetry={() => learningQuery.refetch()}
        />
        <div>
          <Button asChild variant="outline">
            <Link href={`/courses/${slug}`}>Back to Course Details</Link>
          </Button>
        </div>
      </div>
    );
  }

  const { course, enrollment, completed_lesson_ids } = learningQuery.data;
  const completedSet = new Set(completed_lesson_ids);
  const isCurrentCompleted = activeLessonId ? completedSet.has(activeLessonId) : false;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div className="flex flex-col gap-1">
          <Link
            href="/dashboard/courses"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-3.5" />
            My Courses
          </Link>
          <h1 className="text-2xl font-bold">{course.title}</h1>
        </div>
        <div className="flex min-w-52 flex-col gap-1.5">
          <div className="flex justify-between text-xs font-medium">
            <span>Course Progress</span>
            <span>{enrollment.progress_percent}%</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${enrollment.progress_percent}%` }}
            />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <aside className="lg:col-span-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Curriculum</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {course.modules.map((mod, idx) => (
                <div key={mod.id} className="flex flex-col gap-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Module {idx + 1}: {mod.title}
                  </p>
                  <div className="flex flex-col gap-1">
                    {mod.lessons.map((lesson) => {
                      const done = completedSet.has(lesson.id);
                      const active = lesson.id === activeLessonId;
                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          onClick={() => setSelectedLessonId(lesson.id)}
                          className={`flex items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors ${
                            active
                              ? "bg-primary text-primary-foreground"
                              : "hover:bg-muted"
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            {done ? (
                              <CheckCircle2Icon
                                className={`size-4 shrink-0 ${
                                  active ? "text-primary-foreground" : "text-emerald-600"
                                }`}
                              />
                            ) : (
                              <CircleIcon className="size-4 shrink-0 opacity-60" />
                            )}
                            <span className="truncate">{lesson.title}</span>
                          </span>
                          {lesson.duration_minutes ? (
                            <span className="shrink-0 text-xs opacity-75">
                              {lesson.duration_minutes}m
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </aside>

        <main className="lg:col-span-8">
          {!activeLessonId ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                No lessons have been published in this course yet.
              </CardContent>
            </Card>
          ) : lessonQuery.isLoading ? (
            <CardListSkeleton count={1} />
          ) : lessonQuery.isError || !lessonQuery.data ? (
            <ErrorBanner
              message="Failed to load lesson content."
              onRetry={() => lessonQuery.refetch()}
            />
          ) : (
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4 border-b">
                <div>
                  <CardTitle className="text-xl">{lessonQuery.data.title}</CardTitle>
                  {lessonQuery.data.duration_minutes ? (
                    <p className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <ClockIcon className="size-3.5" />
                      {lessonQuery.data.duration_minutes} minutes
                    </p>
                  ) : null}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={isCurrentCompleted ? "outline" : "default"}
                  disabled={progressMutation.isPending}
                  onClick={() =>
                    progressMutation.mutate({
                      courseId: course.id,
                      lessonId: lessonQuery.data.id,
                      completed: !isCurrentCompleted,
                    })
                  }
                >
                  <CheckCircle2Icon className="mr-1.5 size-4" />
                  {isCurrentCompleted ? "Completed" : "Mark Complete"}
                </Button>
              </CardHeader>
              <CardContent className="flex flex-col gap-6 pt-6">
                <div
                  className="prose prose-sm max-w-none dark:prose-invert"
                  dangerouslySetInnerHTML={{ __html: lessonQuery.data.content_html }}
                />

                {lessonQuery.data.resources.length > 0 ? (
                  <div className="rounded-lg border bg-muted/30 p-4">
                    <h3 className="mb-3 text-sm font-semibold">
                      Downloadable Resources
                    </h3>
                    <div className="flex flex-col gap-2">
                      {lessonQuery.data.resources.map((res) => (
                        <div
                          key={res.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background px-3 py-2 text-sm"
                        >
                          <div className="flex items-center gap-2">
                            <FileTextIcon className="size-4 text-primary" />
                            <div>
                              <p className="font-medium">{res.title}</p>
                              <p className="text-xs text-muted-foreground">
                                {res.original_filename} ·{" "}
                                {Math.max(1, Math.round(res.size_bytes / 1024))} KB
                              </p>
                            </div>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={downloadingResourceId === res.id}
                            onClick={() =>
                              handleDownloadResource(course.id, res.id)
                            }
                          >
                            <DownloadIcon className="mr-1.5 size-3.5" />
                            {downloadingResourceId === res.id
                              ? "Preparing..."
                              : "Download PDF"}
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          )}
        </main>
      </div>
    </div>
  );
}

export default function LearnCoursePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);
  return (
    <RequireAuth>
      <CoursePlayerContent slug={slug} />
    </RequireAuth>
  );
}
