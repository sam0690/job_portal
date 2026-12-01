"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  GraduationCapIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { AdminNav } from "@/components/admin/admin-nav";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  createAdminCourse,
  deleteAdminCourse,
  fetchAdminCourses,
  updateAdminCourse,
} from "@/lib/admin-client";

function AdminCoursesContent() {
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [category, setCategory] = useState("");
  const [level, setLevel] = useState<"BEGINNER" | "INTERMEDIATE" | "ADVANCED">(
    "BEGINNER"
  );
  const [instructorName, setInstructorName] = useState("");
  const [isFree, setIsFree] = useState(true);
  const [priceNpr, setPriceNpr] = useState("0");

  const coursesQuery = useQuery({
    queryKey: ["admin-courses", search],
    queryFn: () => fetchAdminCourses(1, search.trim() || undefined),
    enabled: isAuthenticated,
    retry: false,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createAdminCourse({
        title: title.trim(),
        subtitle: subtitle.trim() || null,
        category: category.trim() || null,
        level,
        instructor_name: instructorName.trim(),
        description_html: "",
        is_free: isFree,
        price_npr: isFree ? 0 : Number(priceNpr) || 0,
      }),
    onSuccess: (created) => {
      toast.success("Course created! Opening curriculum builder...");
      queryClient.invalidateQueries({ queryKey: ["admin-courses"] });
      router.push(`/admin/courses/${created.id}`);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to create course.");
    },
  });

  const togglePublishMutation = useMutation({
    mutationFn: ({ id, is_published }: { id: string; is_published: boolean }) =>
      updateAdminCourse(id, { is_published }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["admin-courses"] });
      toast.success(
        updated.is_published ? "Course published." : "Course unpublished."
      );
    },
    onError: () => {
      toast.error("Failed to update course status.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAdminCourse(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-courses"] });
      toast.success("Course deleted.");
    },
    onError: () => {
      toast.error("Failed to delete course.");
    },
  });

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !instructorName.trim()) {
      toast.error("Title and instructor name are required.");
      return;
    }
    createMutation.mutate();
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageHeader
          title="Manage Courses"
          description="Create courses, build curriculum modules & lessons, and attach private PDFs."
        />
        <Button type="button" onClick={() => setShowCreate((prev) => !prev)}>
          <PlusIcon className="mr-1.5 size-4" />
          {showCreate ? "Cancel" : "New Course"}
        </Button>
      </div>
      <AdminNav />

      {showCreate ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Create New Course</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="course-title">Course Title</Label>
                <Input
                  id="course-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Production FastAPI & PostgreSQL"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="course-instructor">Instructor Name</Label>
                <Input
                  id="course-instructor"
                  required
                  value={instructorName}
                  onChange={(e) => setInstructorName(e.target.value)}
                  placeholder="e.g. Sita Gurung"
                />
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="course-subtitle">Subtitle</Label>
                <Input
                  id="course-subtitle"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Short one-line summary for the course card"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="course-category">Category</Label>
                <Input
                  id="course-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Backend, Frontend, DevOps..."
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="course-level">Level</Label>
                <select
                  id="course-level"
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
              <div className="flex items-center gap-4">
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
                  <div className="flex flex-1 flex-col gap-1">
                    <Label htmlFor="course-price">Price (NPR)</Label>
                    <Input
                      id="course-price"
                      type="number"
                      min={1}
                      value={priceNpr}
                      onChange={(e) => setPriceNpr(e.target.value)}
                    />
                  </div>
                ) : null}
              </div>
              <div className="flex items-end justify-end sm:col-span-2">
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? "Creating..." : "Create & Build Curriculum"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="relative max-w-sm">
        <SearchIcon
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          placeholder="Search courses..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {coursesQuery.isLoading ? (
        <CardListSkeleton count={3} />
      ) : coursesQuery.isError ? (
        <ErrorBanner
          message="Failed to load admin courses."
          onRetry={() => coursesQuery.refetch()}
        />
      ) : (coursesQuery.data?.items ?? []).length === 0 ? (
        <EmptyState
          icon={GraduationCapIcon}
          title="No courses created yet"
          description="Create your first course to build modules, lessons, and downloadable PDFs."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {coursesQuery.data?.items.map((course) => (
            <div
              key={course.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-4 text-sm"
            >
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <Link
                    href={`/admin/courses/${course.id}`}
                    className="font-semibold hover:text-primary"
                  >
                    {course.title}
                  </Link>
                  <StatusBadge
                    label={course.is_published ? "Published" : "Draft"}
                    tone={course.is_published ? "success" : "neutral"}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  By {course.instructor_name} · {course.lessons_count} lessons ·{" "}
                  {course.is_free
                    ? "Free"
                    : `NPR ${Number(course.price_npr).toLocaleString()}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild size="sm" variant="outline">
                  <Link href={`/admin/courses/${course.id}`}>
                    <PencilIcon className="mr-1.5 size-3.5" />
                    Curriculum
                  </Link>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={togglePublishMutation.isPending}
                  onClick={() =>
                    togglePublishMutation.mutate({
                      id: course.id,
                      is_published: !course.is_published,
                    })
                  }
                >
                  {course.is_published ? "Unpublish" : "Publish"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={deleteMutation.isPending}
                  onClick={() => {
                    if (window.confirm(`Delete "${course.title}"?`)) {
                      deleteMutation.mutate(course.id);
                    }
                  }}
                >
                  <Trash2Icon className="size-4 text-destructive" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminCoursesPage() {
  return (
    <RequireAuth requireAdmin requirePermission="courses:write">
      <AdminCoursesContent />
    </RequireAuth>
  );
}
