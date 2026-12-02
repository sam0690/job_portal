"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  GraduationCapIcon,
  PencilIcon,
  PlusIcon,
  RocketIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdminShell } from "@/features/admin-dashboard/components/admin-shell";
import { TriageFilterBar } from "@/features/shared/components/triage-filter-bar";
import { WidgetBoundary } from "@/features/shared/components/widget-boundary";
import {
  createAdminCourse,
  deleteAdminCourse,
  fetchAdminCourses,
  updateAdminCourse,
} from "@/lib/admin-client";
import { ApiError } from "@/lib/api-client";
import type { CourseSummary } from "@/types/portal";

const STATUS_PILLS = [
  { label: "All", value: "" },
  { label: "Published", value: "PUBLISHED" },
  { label: "Draft", value: "DRAFT" },
];

function CoursesContent() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [category, setCategory] = useState("");
  const [level, setLevel] = useState<"BEGINNER" | "INTERMEDIATE" | "ADVANCED">(
    "BEGINNER"
  );
  const [instructorName, setInstructorName] = useState("");
  const [isFree, setIsFree] = useState(true);
  const [priceNpr, setPriceNpr] = useState("0");

  const coursesQuery = useSuspenseQuery({
    queryKey: ["admin-courses", 1, search],
    queryFn: () => fetchAdminCourses(1, search.trim() || undefined),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createAdminCourse({
        title: title.trim(),
        subtitle: subtitle.trim() || null,
        category: category.trim() || null,
        level,
        instructor_name: instructorName.trim(),
        description_html: "<p>Course overview coming soon.</p>",
        is_free: isFree,
        price_npr: isFree ? 0 : Number(priceNpr) || 0,
      }),
    onSuccess: (created) => {
      toast.success("Course created");
      setCreateOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["admin-courses"] });
      router.push(`/admin/courses/${created.id}`);
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to create course"
      );
    },
  });

  const togglePublishMutation = useMutation({
    mutationFn: (course: CourseSummary) =>
      updateAdminCourse(course.id, { is_published: !course.is_published }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-courses"] });
      toast.success("Course publish status updated");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAdminCourse(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-courses"] });
      toast.success("Course deleted");
    },
  });

  const filtered = useMemo(() => {
    return coursesQuery.data.items.filter((c) => {
      if (statusFilter === "PUBLISHED") return c.is_published;
      if (statusFilter === "DRAFT") return !c.is_published;
      return true;
    });
  }, [coursesQuery.data.items, statusFilter]);

  const columns = useMemo<ColumnDef<CourseSummary>[]>(
    () => [
      {
        accessorKey: "title",
        header: "Course",
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            {row.original.thumbnail_url ? (
              <img
                src={row.original.thumbnail_url}
                alt={row.original.title}
                className="h-10 w-16 rounded-md border border-border object-cover"
              />
            ) : (
              <div className="flex h-10 w-16 items-center justify-center rounded-md border border-border bg-surface text-primary">
                <GraduationCapIcon className="size-4" />
              </div>
            )}
            <div>
              <Link
                href={`/admin/courses/${row.original.id}`}
                className="font-medium text-foreground hover:text-primary hover:underline"
              >
                {row.original.title}
              </Link>
              <p className="text-xs text-muted-foreground">
                {row.original.instructor_name} · {row.original.lessons_count}{" "}
                lessons
              </p>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "price_npr",
        header: "Pricing",
        cell: ({ row }) => (
          <span className="text-xs font-medium text-foreground">
            {row.original.is_free
              ? "Free"
              : `NPR ${Number(row.original.price_npr).toLocaleString()}`}
          </span>
        ),
      },
      {
        accessorKey: "is_published",
        header: "Status",
        cell: ({ row }) => (
          <StatusBadge
            label={row.original.is_published ? "Published" : "Draft"}
            tone={row.original.is_published ? "success" : "warning"}
          />
        ),
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1.5">
            <Button
              variant="outline"
              size="xs"
              onClick={() => togglePublishMutation.mutate(row.original)}
            >
              <RocketIcon className="size-3" />
              {row.original.is_published ? "Unpublish" : "Publish"}
            </Button>
            <Button variant="outline" size="xs" asChild>
              <Link href={`/admin/courses/${row.original.id}`}>
                <PencilIcon className="size-3" />
                Studio
              </Link>
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete ${row.original.title}`}
              onClick={() => deleteMutation.mutate(row.original.id)}
            >
              <Trash2Icon className="size-3.5 text-muted-foreground hover:text-rose-600" />
            </Button>
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const table = useReactTable({
    data: filtered,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    createMutation.mutate();
  }

  return (
    <div className="space-y-4">
      <TriageFilterBar
        pills={STATUS_PILLS}
        activeValue={statusFilter}
        onPillChange={setStatusFilter}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search course title or instructor..."
        rightSlot={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <PlusIcon className="size-3.5" />
            Create Course
          </Button>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={GraduationCapIcon}
          title="No courses found"
          description="Create a new course to build modules, lessons, and downloadable resources."
          action={
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <PlusIcon className="size-3.5" />
              Create Course
            </Button>
          }
        />
      ) : (
        <Card className="border-border bg-card">
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id}>
                    {hg.headers.map((h) => (
                      <TableHead key={h.id}>
                        {h.isPlaceholder
                          ? null
                          : flexRender(
                              h.column.columnDef.header,
                              h.getContext()
                            )}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Create Course Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create Course</DialogTitle>
            <DialogDescription>
              Start a new course draft and open the curriculum studio.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Course Title *</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Subtitle</Label>
              <Input
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Instructor *</Label>
                <Input
                  value={instructorName}
                  onChange={(e) => setInstructorName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Level</Label>
                <select
                  value={level}
                  onChange={(e) =>
                    setLevel(
                      e.target.value as "BEGINNER" | "INTERMEDIATE" | "ADVANCED"
                    )
                  }
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                >
                  <option value="BEGINNER">Beginner</option>
                  <option value="INTERMEDIATE">Intermediate</option>
                  <option value="ADVANCED">Advanced</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Price (NPR)</Label>
                <Input
                  type="number"
                  disabled={isFree}
                  value={isFree ? "0" : priceNpr}
                  onChange={(e) => setPriceNpr(e.target.value)}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={isFree}
                onChange={(e) => setIsFree(e.target.checked)}
              />
              Free course
            </label>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={
                  !title.trim() ||
                  !instructorName.trim() ||
                  createMutation.isPending
                }
              >
                Create &amp; Open Studio
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AdminCoursesView() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;

  return (
    <AdminShell
      title="Courses Management"
      description="Manage course catalog, pricing, and curriculum modules."
    >
      <WidgetBoundary
        fallback={<Skeleton className="h-80 w-full rounded-xl" />}
        errorTitle="Unable to load courses"
      >
        <CoursesContent />
      </WidgetBoundary>
    </AdminShell>
  );
}
