"use client";

import { use, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  FileTextIcon,
  ImageIcon,
  PlusIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { toast } from "sonner";
import { AdminNav } from "@/components/admin/admin-nav";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { StatusBadge } from "@/components/ui/status-badge";
import type { AdminCourseDetail } from "@/types/portal";
import {
  confirmCourseResourceUpload,
  confirmCourseThumbnailUpload,
  createCourseLesson,
  createCourseModule,
  createCourseResourceUploadUrl,
  createCourseThumbnailUploadUrl,
  deleteCourseLesson,
  deleteCourseModule,
  deleteCourseResource,
  fetchAdminCourseDetail,
  updateAdminCourse,
  updateCourseLesson,
} from "@/lib/admin-client";

function AdminCourseBuilderContent({ courseId }: { courseId: string }) {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const courseQuery = useQuery({
    queryKey: ["admin-course", courseId],
    queryFn: () => fetchAdminCourseDetail(courseId),
    enabled: isAuthenticated,
    retry: false,
  });

  const [newModuleTitle, setNewModuleTitle] = useState("");
  const [activeModuleForLesson, setActiveModuleForLesson] = useState<string | null>(
    null
  );
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonDuration, setLessonDuration] = useState("");
  const [lessonIsPreview, setLessonIsPreview] = useState(false);
  const [lessonHtml, setLessonHtml] = useState("");
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [uploadingLessonId, setUploadingLessonId] = useState<string | null>(null);

  const invalidateCourse = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-course", courseId] });
    queryClient.invalidateQueries({ queryKey: ["admin-courses"] });
  };

  const togglePublishMutation = useMutation({
    mutationFn: (publish: boolean) =>
      updateAdminCourse(courseId, { is_published: publish }),
    onSuccess: (updated) => {
      invalidateCourse();
      toast.success(
        updated.is_published ? "Course published." : "Course unpublished."
      );
    },
  });

  const addModuleMutation = useMutation({
    mutationFn: () =>
      createCourseModule(courseId, {
        title: newModuleTitle.trim(),
        sort_order: courseQuery.data?.modules.length ?? 0,
      }),
    onSuccess: () => {
      setNewModuleTitle("");
      invalidateCourse();
      toast.success("Module added.");
    },
  });

  const removeModuleMutation = useMutation({
    mutationFn: (moduleId: string) => deleteCourseModule(courseId, moduleId),
    onSuccess: () => {
      invalidateCourse();
      toast.success("Module deleted.");
    },
  });

  const addLessonMutation = useMutation({
    mutationFn: (moduleId: string) => {
      const mod = courseQuery.data?.modules.find((m) => m.id === moduleId);
      return createCourseLesson(courseId, moduleId, {
        title: lessonTitle.trim(),
        content_html: lessonHtml,
        duration_minutes: lessonDuration ? Number(lessonDuration) : null,
        is_preview: lessonIsPreview,
        sort_order: mod?.lessons.length ?? 0,
      });
    },
    onSuccess: () => {
      setActiveModuleForLesson(null);
      setLessonTitle("");
      setLessonDuration("");
      setLessonIsPreview(false);
      setLessonHtml("");
      invalidateCourse();
      toast.success("Lesson added.");
    },
  });

  const togglePreviewMutation = useMutation({
    mutationFn: ({
      lessonId,
      is_preview,
    }: {
      lessonId: string;
      is_preview: boolean;
    }) => updateCourseLesson(courseId, lessonId, { is_preview }),
    onSuccess: () => {
      invalidateCourse();
    },
  });

  const removeLessonMutation = useMutation({
    mutationFn: (lessonId: string) => deleteCourseLesson(courseId, lessonId),
    onSuccess: () => {
      invalidateCourse();
      toast.success("Lesson deleted.");
    },
  });

  const removeResourceMutation = useMutation({
    mutationFn: (resourceId: string) => deleteCourseResource(courseId, resourceId),
    onSuccess: () => {
      invalidateCourse();
      toast.success("Resource removed.");
    },
  });

  async function handleThumbnailUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (
      file.type !== "image/png" &&
      file.type !== "image/jpeg" &&
      file.type !== "image/webp"
    ) {
      toast.error("Thumbnail must be PNG, JPEG, or WebP.");
      return;
    }
    setUploadingThumb(true);
    try {
      const intent = await createCourseThumbnailUploadUrl(courseId, {
        filename: file.name,
        content_type: file.type,
        size_bytes: file.size,
      });
      const putRes = await fetch(intent.upload_url, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!putRes.ok) throw new Error("Upload to storage failed");
      await confirmCourseThumbnailUpload(courseId, intent.file_id);
      invalidateCourse();
      toast.success("Thumbnail uploaded.");
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to upload thumbnail."
      );
    } finally {
      setUploadingThumb(false);
      e.target.value = "";
    }
  }

  async function handleResourceUpload(
    lessonId: string,
    e: ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== "application/pdf") {
      toast.error("Course resources must be PDF files.");
      return;
    }
    setUploadingLessonId(lessonId);
    try {
      const intent = await createCourseResourceUploadUrl(courseId, lessonId, {
        filename: file.name,
        content_type: "application/pdf",
        size_bytes: file.size,
      });
      const putRes = await fetch(intent.upload_url, {
        method: "PUT",
        headers: { "Content-Type": "application/pdf" },
        body: file,
      });
      if (!putRes.ok) throw new Error("Upload to storage failed");
      await confirmCourseResourceUpload(courseId, lessonId, {
        file_id: intent.file_id,
        title: file.name.replace(/\.pdf$/i, ""),
        sort_order: 0,
      });
      invalidateCourse();
      toast.success("PDF resource attached.");
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to upload PDF resource."
      );
    } finally {
      setUploadingLessonId(null);
      e.target.value = "";
    }
  }

  if (courseQuery.isLoading) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        <CardListSkeleton count={3} />
      </div>
    );
  }

  if (courseQuery.isError || !courseQuery.data) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        <ErrorBanner
          message="Failed to load course details."
          onRetry={() => courseQuery.refetch()}
        />
      </div>
    );
  }

  const course = courseQuery.data;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Link
            href="/admin/courses"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-3.5" />
            All Courses
          </Link>
          <PageHeader
            title={course.title}
            description={`Slug: /courses/${course.slug}`}
          />
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge
            label={course.is_published ? "Published" : "Draft"}
            tone={course.is_published ? "success" : "neutral"}
          />
          <Button
            type="button"
            variant={course.is_published ? "outline" : "default"}
            disabled={togglePublishMutation.isPending}
            onClick={() => togglePublishMutation.mutate(!course.is_published)}
          >
            {course.is_published ? "Unpublish" : "Publish Course"}
          </Button>
        </div>
      </div>
      <AdminNav />

      <div className="grid gap-6 lg:grid-cols-3">
        <CourseMetadataCard
          key={`${course.id}-${course.updated_at}`}
          course={course}
          onSaved={invalidateCourse}
        />

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ImageIcon className="size-4" />
              Thumbnail
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {course.thumbnail_url ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={course.thumbnail_url}
                alt={course.title}
                className="aspect-video w-full rounded-lg border object-cover"
              />
            ) : (
              <div className="flex aspect-video items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">
                No thumbnail uploaded
              </div>
            )}
            <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted">
              <UploadIcon className="size-4" />
              {uploadingThumb ? "Uploading..." : "Upload Thumbnail (PNG/JPG/WebP)"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                disabled={uploadingThumb}
                onChange={handleThumbnailUpload}
              />
            </label>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
          <CardTitle>Curriculum Modules &amp; Lessons</CardTitle>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newModuleTitle.trim()) addModuleMutation.mutate();
            }}
            className="flex gap-2"
          >
            <Input
              placeholder="New module title..."
              value={newModuleTitle}
              onChange={(e) => setNewModuleTitle(e.target.value)}
              className="w-60"
            />
            <Button
              type="submit"
              size="sm"
              disabled={!newModuleTitle.trim() || addModuleMutation.isPending}
            >
              <PlusIcon className="mr-1 size-4" />
              Add Module
            </Button>
          </form>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          {course.modules.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Add your first module above to start building lessons.
            </p>
          ) : (
            course.modules.map((mod, idx) => (
              <div key={mod.id} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                  <div>
                    <h3 className="font-semibold">
                      Module {idx + 1}: {mod.title}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {mod.lessons.length} lessons
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setActiveModuleForLesson(
                          activeModuleForLesson === mod.id ? null : mod.id
                        )
                      }
                    >
                      <PlusIcon className="mr-1 size-3.5" />
                      Add Lesson
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => removeModuleMutation.mutate(mod.id)}
                    >
                      <Trash2Icon className="size-4 text-destructive" />
                    </Button>
                  </div>
                </div>

                {activeModuleForLesson === mod.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (lessonTitle.trim()) addLessonMutation.mutate(mod.id);
                    }}
                    className="mt-4 flex flex-col gap-3 rounded-md border bg-muted/30 p-4"
                  >
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Input
                        placeholder="Lesson title"
                        required
                        value={lessonTitle}
                        onChange={(e) => setLessonTitle(e.target.value)}
                        className="sm:col-span-2"
                      />
                      <Input
                        type="number"
                        min={0}
                        placeholder="Duration (min)"
                        value={lessonDuration}
                        onChange={(e) => setLessonDuration(e.target.value)}
                      />
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={lessonIsPreview}
                        onChange={(e) => setLessonIsPreview(e.target.checked)}
                      />
                      Free Preview Lesson
                    </label>
                    <RichTextEditor
                      value={lessonHtml}
                      onChange={setLessonHtml}
                      placeholder="Write lesson content..."
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setActiveModuleForLesson(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        disabled={addLessonMutation.isPending}
                      >
                        {addLessonMutation.isPending ? "Saving..." : "Save Lesson"}
                      </Button>
                    </div>
                  </form>
                ) : null}

                <div className="mt-3 flex flex-col gap-2">
                  {mod.lessons.map((lesson) => (
                    <div
                      key={lesson.id}
                      className="flex flex-col gap-2 rounded-md border bg-background p-3 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{lesson.title}</span>
                          {lesson.is_preview ? (
                            <Badge variant="secondary">Preview</Badge>
                          ) : null}
                          {lesson.duration_minutes ? (
                            <span className="text-xs text-muted-foreground">
                              {lesson.duration_minutes}m
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              togglePreviewMutation.mutate({
                                lessonId: lesson.id,
                                is_preview: !lesson.is_preview,
                              })
                            }
                          >
                            {lesson.is_preview ? "Disable Preview" : "Make Preview"}
                          </Button>
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted">
                            <UploadIcon className="size-3.5" />
                            {uploadingLessonId === lesson.id
                              ? "Uploading..."
                              : "Attach PDF"}
                            <input
                              type="file"
                              accept="application/pdf"
                              className="sr-only"
                              disabled={uploadingLessonId === lesson.id}
                              onChange={(e) => handleResourceUpload(lesson.id, e)}
                            />
                          </label>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => removeLessonMutation.mutate(lesson.id)}
                          >
                            <Trash2Icon className="size-4 text-destructive" />
                          </Button>
                        </div>
                      </div>
                      {lesson.resources.length > 0 ? (
                        <div className="flex flex-wrap gap-2 pl-2">
                          {lesson.resources.map((res) => (
                            <div
                              key={res.id}
                              className="inline-flex items-center gap-2 rounded border bg-muted/40 px-2.5 py-1 text-xs"
                            >
                              <FileTextIcon className="size-3.5 text-primary" />
                              <span>{res.original_filename}</span>
                              <button
                                type="button"
                                className="text-destructive hover:underline"
                                onClick={() => removeResourceMutation.mutate(res.id)}
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function CourseMetadataCard({
  course,
  onSaved,
}: {
  course: AdminCourseDetail;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(course.title);
  const [subtitle, setSubtitle] = useState(course.subtitle ?? "");
  const [category, setCategory] = useState(course.category ?? "");
  const [level, setLevel] = useState<"BEGINNER" | "INTERMEDIATE" | "ADVANCED">(
    (course.level as "BEGINNER" | "INTERMEDIATE" | "ADVANCED") ?? "BEGINNER"
  );
  const [instructorName, setInstructorName] = useState(course.instructor_name);
  const [instructorBio, setInstructorBio] = useState(course.instructor_bio ?? "");
  const [descriptionHtml, setDescriptionHtml] = useState(course.description_html);
  const [isFree, setIsFree] = useState(course.is_free);
  const [priceNpr, setPriceNpr] = useState(String(course.price_npr));

  const saveMetaMutation = useMutation({
    mutationFn: () =>
      updateAdminCourse(course.id, {
        title: title.trim(),
        subtitle: subtitle.trim() || null,
        category: category.trim() || null,
        level,
        instructor_name: instructorName.trim(),
        instructor_bio: instructorBio.trim() || null,
        description_html: descriptionHtml,
        is_free: isFree,
        price_npr: isFree ? 0 : Number(priceNpr) || 0,
      }),
    onSuccess: () => {
      onSaved();
      toast.success("Course details saved.");
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to save course.");
    },
  });

  function handleSaveMeta(e: FormEvent) {
    e.preventDefault();
    saveMetaMutation.mutate();
  }

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>Course Details</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSaveMeta} className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="edit-title">Title</Label>
            <Input
              id="edit-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="edit-instructor">Instructor Name</Label>
            <Input
              id="edit-instructor"
              required
              value={instructorName}
              onChange={(e) => setInstructorName(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="edit-subtitle">Subtitle</Label>
            <Input
              id="edit-subtitle"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="edit-category">Category</Label>
            <Input
              id="edit-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="edit-level">Level</Label>
            <select
              id="edit-level"
              value={level}
              onChange={(e) =>
                setLevel(
                  e.target.value as "BEGINNER" | "INTERMEDIATE" | "ADVANCED"
                )
              }
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="BEGINNER">Beginner</option>
              <option value="INTERMEDIATE">Intermediate</option>
              <option value="ADVANCED">Advanced</option>
            </select>
          </div>
          <div className="flex items-center gap-4 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isFree}
                onChange={(e) => {
                  setIsFree(e.target.checked);
                  if (e.target.checked) setPriceNpr("0");
                }}
              />
              Free Course
            </label>
            {!isFree ? (
              <div className="flex items-center gap-2">
                <Label htmlFor="edit-price">Price (NPR)</Label>
                <Input
                  id="edit-price"
                  type="number"
                  min={1}
                  className="w-36"
                  value={priceNpr}
                  onChange={(e) => setPriceNpr(e.target.value)}
                />
              </div>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="edit-bio">Instructor Bio</Label>
            <textarea
              id="edit-bio"
              rows={3}
              value={instructorBio}
              onChange={(e) => setInstructorBio(e.target.value)}
              className="rounded-md border border-input bg-background p-2.5 text-sm"
            />
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label>Course Description</Label>
            <RichTextEditor
              value={descriptionHtml}
              onChange={setDescriptionHtml}
              placeholder="Describe what students will learn..."
            />
          </div>
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" disabled={saveMetaMutation.isPending}>
              {saveMetaMutation.isPending ? "Saving..." : "Save Details"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export default function AdminCourseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <RequireAuth requireAdmin requirePermission="courses:write">
      <AdminCourseBuilderContent courseId={id} />
    </RequireAuth>
  );
}
