"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  BookOpenIcon,
  CheckCircle2Icon,
  ClockIcon,
  EyeIcon,
  FileTextIcon,
  GraduationCapIcon,
  LockIcon,
  PlayCircleIcon,
  UserIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  enrollInFreeCourse,
  fetchMyEnrollments,
  fetchPreviewLessonContent,
} from "@/lib/courses-client";
import type { CourseDetail, CourseLessonContent } from "@/types/portal";

interface CourseDetailClientProps {
  course: CourseDetail;
}

export function CourseDetailClient({ course }: CourseDetailClientProps) {
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const [previewLesson, setPreviewLesson] = useState<CourseLessonContent | null>(
    null
  );
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);

  const enrollmentsQuery = useQuery({
    queryKey: ["my-enrollments"],
    queryFn: () => fetchMyEnrollments(),
    enabled: isAuthenticated,
    retry: false,
  });

  const activeEnrollment = enrollmentsQuery.data?.find(
    (e) => e.course_id === course.id && e.status === "ACTIVE"
  );

  const enrollMutation = useMutation({
    mutationFn: () => enrollInFreeCourse(course.id),
    onSuccess: () => {
      toast.success("Enrolled successfully! Opening learning player...");
      router.push(`/dashboard/courses/${course.slug}/learn`);
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error ? err.message : "Unable to enroll in this course.";
      toast.error(msg);
    },
  });

  async function handleOpenPreview(lessonId: string) {
    setPreviewLoadingId(lessonId);
    try {
      const content = await fetchPreviewLessonContent(course.slug, lessonId);
      setPreviewLesson(content);
    } catch {
      toast.error("Failed to load preview lesson.");
    } finally {
      setPreviewLoadingId(null);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6">
      <div className="grid gap-8 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                label={
                  course.is_free
                    ? "Free"
                    : `NPR ${Number(course.price_npr).toLocaleString()}`
                }
                tone={course.is_free ? "success" : "info"}
              />
              {course.category ? (
                <Badge variant="secondary">{course.category}</Badge>
              ) : null}
              {course.level ? (
                <Badge variant="outline">{course.level}</Badge>
              ) : null}
            </div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              {course.title}
            </h1>
            {course.subtitle ? (
              <p className="text-lg text-muted-foreground">{course.subtitle}</p>
            ) : null}
            <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <UserIcon className="size-4" aria-hidden="true" />
                Instructor: <strong className="text-foreground">{course.instructor_name}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <BookOpenIcon className="size-4" aria-hidden="true" />
                {course.lessons_count} lessons
              </span>
            </div>
          </div>

          {course.thumbnail_url ? (
            <div className="overflow-hidden rounded-xl border bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={course.thumbnail_url}
                alt={course.title}
                className="aspect-video w-full object-cover"
              />
            </div>
          ) : null}

          {course.description_html ? (
            <Card>
              <CardHeader>
                <CardTitle>About this course</CardTitle>
              </CardHeader>
              <CardContent>
                <div
                  className="prose prose-sm max-w-none dark:prose-invert"
                  dangerouslySetInnerHTML={{ __html: course.description_html }}
                />
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Curriculum</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {course.modules.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Curriculum modules are being prepared.
                </p>
              ) : (
                course.modules.map((mod, idx) => (
                  <div key={mod.id} className="rounded-lg border">
                    <div className="border-b bg-muted/40 px-4 py-3">
                      <p className="font-semibold">
                        Module {idx + 1}: {mod.title}
                      </p>
                      {mod.description ? (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {mod.description}
                        </p>
                      ) : null}
                    </div>
                    <ul className="divide-y">
                      {mod.lessons.map((lesson) => (
                        <li
                          key={lesson.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                        >
                          <div className="flex items-center gap-2.5">
                            {lesson.is_preview || activeEnrollment ? (
                              <PlayCircleIcon
                                className="size-4 shrink-0 text-primary"
                                aria-hidden="true"
                              />
                            ) : (
                              <LockIcon
                                className="size-4 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                            )}
                            <span>{lesson.title}</span>
                            {lesson.resources_count > 0 ? (
                              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                <FileTextIcon className="size-3" aria-hidden="true" />
                                {lesson.resources_count} PDF
                              </span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-3">
                            {lesson.duration_minutes ? (
                              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                <ClockIcon className="size-3" aria-hidden="true" />
                                {lesson.duration_minutes}m
                              </span>
                            ) : null}
                            {lesson.is_preview ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={previewLoadingId === lesson.id}
                                onClick={() => handleOpenPreview(lesson.id)}
                              >
                                <EyeIcon className="mr-1.5 size-3.5" />
                                {previewLoadingId === lesson.id
                                  ? "Loading..."
                                  : "Preview"}
                              </Button>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {course.instructor_bio ? (
            <Card>
              <CardHeader>
                <CardTitle>Instructor</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 text-sm">
                <p className="font-semibold">{course.instructor_name}</p>
                <p className="whitespace-pre-line text-muted-foreground">
                  {course.instructor_bio}
                </p>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="lg:col-span-1">
          <Card className="sticky top-24">
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>
                  {course.is_free
                    ? "Free Course"
                    : `NPR ${Number(course.price_npr).toLocaleString()}`}
                </span>
                <GraduationCapIcon
                  className="size-5 text-primary"
                  aria-hidden="true"
                />
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {activeEnrollment ? (
                <>
                  <div className="flex items-center gap-2 rounded-md bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2Icon className="size-4 shrink-0" />
                    <span>
                      Enrolled · {activeEnrollment.progress_percent}% complete
                    </span>
                  </div>
                  <Button asChild className="w-full">
                    <Link href={`/dashboard/courses/${course.slug}/learn`}>
                      Continue Learning
                    </Link>
                  </Button>
                </>
              ) : course.is_free ? (
                isAuthenticated ? (
                  <Button
                    type="button"
                    className="w-full"
                    disabled={enrollMutation.isPending}
                    onClick={() => enrollMutation.mutate()}
                  >
                    {enrollMutation.isPending ? "Enrolling..." : "Enroll for Free"}
                  </Button>
                ) : (
                  <Button asChild className="w-full">
                    <Link href={`/login?next=/courses/${course.slug}`}>
                      Sign in to Enroll Free
                    </Link>
                  </Button>
                )
              ) : (
                <div className="flex flex-col gap-2">
                  <Button asChild className="w-full">
                    <Link
                      href={
                        isAuthenticated
                          ? `/courses/${course.slug}/checkout`
                          : `/login?next=/courses/${course.slug}/checkout`
                      }
                    >
                      {isAuthenticated
                        ? `Buy Course — NPR ${Number(course.price_npr).toLocaleString()}`
                        : "Sign in to Purchase"}
                    </Link>
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Pay securely with eSewa, Khalti, or Bank Transfer.
                  </p>
                </div>
              )}

              <ul className="flex flex-col gap-2 border-t pt-4 text-xs text-muted-foreground">
                <li>• {course.modules.length} curriculum modules</li>
                <li>• {course.lessons_count} structured lessons</li>
                <li>• Downloadable PDF resources included</li>
                <li>• Self-paced progress tracking</li>
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>

      {previewLesson ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview: ${previewLesson.title}`}
        >
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border bg-background p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b pb-4">
              <div>
                <Badge variant="secondary" className="mb-1">
                  Free Preview
                </Badge>
                <h2 className="text-xl font-semibold">{previewLesson.title}</h2>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPreviewLesson(null)}
              >
                Close
              </Button>
            </div>
            <div
              className="prose prose-sm mt-4 max-w-none dark:prose-invert"
              dangerouslySetInnerHTML={{ __html: previewLesson.content_html }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
