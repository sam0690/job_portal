"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  ArchiveIcon,
  BriefcaseIcon,
  ExternalLinkIcon,
  PencilIcon,
  PlusIcon,
  RocketIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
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
  getJobStatusMeta,
  hoursUntil,
} from "@/features/shared/lib/status-semantics";
import {
  createAdminJob,
  deleteAdminJob,
  fetchAdminCompanies,
  fetchAdminJobs,
  transitionAdminJob,
  updateAdminJob,
  type JobUpsertPayload,
} from "@/lib/admin-client";
import { ApiError } from "@/lib/api-client";
import { searchSkills } from "@/lib/candidate-client";
import { fetchJobCategories } from "@/lib/jobs-client";
import type {
  AdminJobDetail,
  ExperienceLevel,
  JobStatus,
  JobType,
  WorkMode,
} from "@/types/portal";

const STATUS_PILLS = [
  { label: "All", value: "" },
  { label: "Published", value: "PUBLISHED" },
  { label: "Draft", value: "DRAFT" },
  { label: "Scheduled", value: "SCHEDULED" },
  { label: "Expiring <48h", value: "EXPIRING_SOON" },
  { label: "Expired", value: "EXPIRED" },
  { label: "Archived", value: "ARCHIVED" },
];

function JobsContent() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<AdminJobDetail | null>(null);

  // Form state
  const [title, setTitle] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [location, setLocation] = useState("");
  const [workMode, setWorkMode] = useState<WorkMode>("HYBRID");
  const [jobType, setJobType] = useState<JobType>("FULL_TIME");
  const [experienceLevel, setExperienceLevel] =
    useState<ExperienceLevel>("MID");
  const [salaryMin, setSalaryMin] = useState("");
  const [salaryMax, setSalaryMax] = useState("");
  const [isSalaryVisible, setIsSalaryVisible] = useState(true);
  const [descriptionHtml, setDescriptionHtml] = useState("<p></p>");
  const [requirementsHtml, setRequirementsHtml] = useState("");
  const [responsibilitiesHtml, setResponsibilitiesHtml] = useState("");
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([]);
  const [statusChoice, setStatusChoice] = useState<
    "DRAFT" | "SCHEDULED" | "PUBLISHED"
  >("PUBLISHED");
  const [expiresAt, setExpiresAt] = useState("");

  const jobsQuery = useSuspenseQuery({
    queryKey: ["admin-jobs", statusFilter === "EXPIRING_SOON" ? "PUBLISHED" : statusFilter],
    queryFn: () =>
      fetchAdminJobs(
        1,
        statusFilter === "EXPIRING_SOON"
          ? "PUBLISHED"
          : statusFilter || undefined
      ),
  });

  const companiesQuery = useQuery({
    queryKey: ["admin-companies"],
    queryFn: () => fetchAdminCompanies(),
  });

  const categoriesQuery = useQuery({
    queryKey: ["job-categories"],
    queryFn: () => fetchJobCategories(),
  });

  const skillsQuery = useQuery({
    queryKey: ["skills-search", ""],
    queryFn: () => searchSkills(""),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload: JobUpsertPayload = {
        title: title.trim(),
        company_id: companyId,
        category_id: categoryId || null,
        description_html: descriptionHtml,
        requirements_html: requirementsHtml || null,
        responsibilities_html: responsibilitiesHtml || null,
        location: location.trim() || null,
        work_mode: workMode,
        job_type: jobType,
        experience_level: experienceLevel,
        salary_min: salaryMin ? Number(salaryMin) : null,
        salary_max: salaryMax ? Number(salaryMax) : null,
        is_salary_visible: isSalaryVisible,
        skill_ids: selectedSkillIds,
        status: statusChoice,
        expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
      };
      return editing
        ? updateAdminJob(editing.id, payload)
        : createAdminJob(payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-jobs"] });
      void queryClient.invalidateQueries({
        queryKey: ["admin-analytics-summary"],
      });
      setEditorOpen(false);
      setEditing(null);
      toast.success(editing ? "Job updated" : "Job created");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to save job"
      );
    },
  });

  const transitionMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: JobStatus }) =>
      transitionAdminJob(id, { status }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-jobs"] });
      void queryClient.invalidateQueries({
        queryKey: ["admin-analytics-summary"],
      });
      toast.success("Job status updated");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to transition job"
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAdminJob(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-jobs"] });
      toast.success("Job deleted");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to delete job"
      );
    },
  });

  function openCreate() {
    setEditing(null);
    setTitle("");
    setCompanyId(companiesQuery.data?.items[0]?.id ?? "");
    setCategoryId("");
    setLocation("");
    setWorkMode("HYBRID");
    setJobType("FULL_TIME");
    setExperienceLevel("MID");
    setSalaryMin("");
    setSalaryMax("");
    setIsSalaryVisible(true);
    setDescriptionHtml("<p></p>");
    setRequirementsHtml("");
    setResponsibilitiesHtml("");
    setSelectedSkillIds([]);
    setStatusChoice("PUBLISHED");
    setExpiresAt("");
    setEditorOpen(true);
  }

  function openEdit(job: AdminJobDetail) {
    setEditing(job);
    setTitle(job.title);
    setCompanyId(job.company.id);
    setCategoryId(job.category?.id ?? "");
    setLocation(job.location ?? "");
    setWorkMode(job.work_mode);
    setJobType(job.job_type);
    setExperienceLevel(job.experience_level);
    setSalaryMin(job.salary_min ? String(job.salary_min) : "");
    setSalaryMax(job.salary_max ? String(job.salary_max) : "");
    setIsSalaryVisible(job.is_salary_visible);
    setDescriptionHtml(job.description_html || "<p></p>");
    setRequirementsHtml(job.requirements_html ?? "");
    setResponsibilitiesHtml(job.responsibilities_html ?? "");
    setSelectedSkillIds(job.skill_items?.map((s) => s.id) ?? []);
    setStatusChoice(
      job.status === "DRAFT" || job.status === "SCHEDULED"
        ? job.status
        : "PUBLISHED"
    );
    setExpiresAt(job.expires_at ? job.expires_at.slice(0, 16) : "");
    setEditorOpen(true);
  }

  const filteredJobs = useMemo(() => {
    return jobsQuery.data.items.filter((job) => {
      if (statusFilter === "EXPIRING_SOON") {
        const hrs = hoursUntil(job.expires_at);
        if (hrs === null || hrs <= 0 || hrs > 48) return false;
      }
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        job.title.toLowerCase().includes(q) ||
        job.slug.toLowerCase().includes(q) ||
        job.company.name.toLowerCase().includes(q)
      );
    });
  }, [jobsQuery.data.items, statusFilter, search]);

  const columns = useMemo<ColumnDef<AdminJobDetail>[]>(
    () => [
      {
        accessorKey: "title",
        header: "Role & Company",
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-foreground">{row.original.title}</p>
            <p className="text-xs text-muted-foreground">
              {row.original.company.name} ·{" "}
              <span className="font-mono">/{row.original.slug}</span>
            </p>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => {
          const meta = getJobStatusMeta(row.original.status);
          const hrs = hoursUntil(row.original.expires_at);
          const expiringSoon =
            row.original.status === "PUBLISHED" &&
            hrs !== null &&
            hrs > 0 &&
            hrs <= 48;
          return (
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge label={meta.label} tone={meta.tone} />
              {expiringSoon ? (
                <StatusBadge
                  label={`${Math.max(1, Math.round(hrs!))}h left`}
                  tone="danger"
                />
              ) : null}
            </div>
          );
        },
      },
      {
        accessorKey: "applications_count",
        header: "Applicants",
        cell: ({ row }) => (
          <Link
            href={`/admin/applications?job_id=${row.original.id}`}
            className="text-xs font-medium text-primary hover:underline"
          >
            {row.original.applications_count} applicants
          </Link>
        ),
      },
      {
        accessorKey: "views_count",
        header: "Views",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.views_count ?? 0}
          </span>
        ),
      },
      {
        accessorKey: "expires_at",
        header: "Expires",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.expires_at
              ? new Date(row.original.expires_at).toLocaleDateString()
              : "No expiry"}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            {row.original.status === "PUBLISHED" ? (
              <Button variant="ghost" size="icon-sm" asChild>
                <Link
                  href={`/jobs/${row.original.slug}`}
                  aria-label="View public job"
                >
                  <ExternalLinkIcon className="size-3.5" />
                </Link>
              </Button>
            ) : null}
            {row.original.status === "DRAFT" ? (
              <Button
                variant="outline"
                size="xs"
                onClick={() =>
                  transitionMutation.mutate({
                    id: row.original.id,
                    status: "PUBLISHED",
                  })
                }
              >
                <RocketIcon className="size-3" />
                Publish
              </Button>
            ) : row.original.status === "PUBLISHED" ? (
              <Button
                variant="outline"
                size="xs"
                onClick={() =>
                  transitionMutation.mutate({
                    id: row.original.id,
                    status: "ARCHIVED",
                  })
                }
              >
                <ArchiveIcon className="size-3" />
                Archive
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="xs"
              onClick={() => openEdit(row.original)}
            >
              <PencilIcon className="size-3" />
              Edit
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
    data: filteredJobs,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div className="space-y-4">
      <TriageFilterBar
        pills={STATUS_PILLS}
        activeValue={statusFilter}
        onPillChange={setStatusFilter}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search job title, slug, or company..."
        rightSlot={
          <Button size="sm" onClick={openCreate}>
            <PlusIcon className="size-3.5" />
            Create Job
          </Button>
        }
      />

      {filteredJobs.length === 0 ? (
        <EmptyState
          icon={BriefcaseIcon}
          title="No jobs match this filter"
          description="Create a new job listing or reset your status filter."
          action={
            <Button size="sm" onClick={openCreate}>
              <PlusIcon className="size-3.5" />
              Create Job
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

      {/* Structured Multi-Section Slide-Over Job Editor */}
      <Sheet open={editorOpen} onOpenChange={setEditorOpen}>
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl"
        >
          <SheetHeader className="border-b border-border px-6 py-4">
            <SheetTitle>
              {editing ? `Edit: ${editing.title}` : "Create New Job"}
            </SheetTitle>
            <SheetDescription>
              Configure job details, requirements, compensation, and publishing
              schedule.
            </SheetDescription>
          </SheetHeader>

          <form
            id="admin-job-editor"
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
            className="flex-1 space-y-5 overflow-y-auto p-6"
          >
            <div className="space-y-3">
              <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                1. Role &amp; Company
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="j-title">Job Title *</Label>
                  <Input
                    id="j-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="j-company">Company *</Label>
                  <select
                    id="j-company"
                    value={companyId}
                    onChange={(e) => setCompanyId(e.target.value)}
                    required
                    className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Select company...</option>
                    {(companiesQuery.data?.items ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="j-category">Category</Label>
                  <select
                    id="j-category"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Uncategorized</option>
                    {(categoriesQuery.data ?? []).map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                2. Classification &amp; Compensation
              </h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="j-mode">Work Mode</Label>
                  <select
                    id="j-mode"
                    value={workMode}
                    onChange={(e) => setWorkMode(e.target.value as WorkMode)}
                    className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                  >
                    <option value="ONSITE">Onsite</option>
                    <option value="HYBRID">Hybrid</option>
                    <option value="REMOTE">Remote</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="j-type">Job Type</Label>
                  <select
                    id="j-type"
                    value={jobType}
                    onChange={(e) => setJobType(e.target.value as JobType)}
                    className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                  >
                    <option value="FULL_TIME">Full Time</option>
                    <option value="PART_TIME">Part Time</option>
                    <option value="CONTRACT">Contract</option>
                    <option value="INTERNSHIP">Internship</option>
                    <option value="FREELANCE">Freelance</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="j-level">Experience</Label>
                  <select
                    id="j-level"
                    value={experienceLevel}
                    onChange={(e) =>
                      setExperienceLevel(e.target.value as ExperienceLevel)
                    }
                    className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                  >
                    <option value="ENTRY">Entry</option>
                    <option value="MID">Mid</option>
                    <option value="SENIOR">Senior</option>
                    <option value="LEAD">Lead</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="j-loc">Location</Label>
                  <Input
                    id="j-loc"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="j-smin">Salary Min (NPR)</Label>
                  <Input
                    id="j-smin"
                    type="number"
                    value={salaryMin}
                    onChange={(e) => setSalaryMin(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="j-smax">Salary Max (NPR)</Label>
                  <Input
                    id="j-smax"
                    type="number"
                    value={salaryMax}
                    onChange={(e) => setSalaryMax(e.target.value)}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={isSalaryVisible}
                  onChange={(e) => setIsSalaryVisible(e.target.checked)}
                />
                Display salary range publicly
              </label>
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                3. Description &amp; Skills
              </h3>
              <div className="space-y-1.5">
                <Label>Job Description *</Label>
                <RichTextEditor
                  value={descriptionHtml}
                  onChange={setDescriptionHtml}
                />
              </div>

              {(skillsQuery.data ?? []).length > 0 ? (
                <div className="space-y-1.5">
                  <Label>Skills</Label>
                  <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-border p-2.5">
                    {(skillsQuery.data ?? []).map((skill) => {
                      const active = selectedSkillIds.includes(skill.id);
                      return (
                        <button
                          key={skill.id}
                          type="button"
                          onClick={() =>
                            setSelectedSkillIds((prev) =>
                              active
                                ? prev.filter((id) => id !== skill.id)
                                : [...prev, skill.id]
                            )
                          }
                          className={`rounded-md border px-2 py-0.5 text-xs ${
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border text-muted-foreground"
                          }`}
                        >
                          {skill.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                4. Publishing &amp; Expiry
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="j-status">Initial / Target Status</Label>
                  <select
                    id="j-status"
                    value={statusChoice}
                    onChange={(e) =>
                      setStatusChoice(
                        e.target.value as "DRAFT" | "SCHEDULED" | "PUBLISHED"
                      )
                    }
                    className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                  >
                    <option value="DRAFT">Draft</option>
                    <option value="SCHEDULED">Scheduled</option>
                    <option value="PUBLISHED">Published</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="j-exp">Expires At</Label>
                  <Input
                    id="j-exp"
                    type="datetime-local"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                  />
                </div>
              </div>
            </div>
          </form>

          <SheetFooter className="flex-row justify-end gap-2 border-t border-border px-6 py-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditorOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="admin-job-editor"
              size="sm"
              disabled={!title.trim() || !companyId || saveMutation.isPending}
            >
              {editing ? "Save Job" : "Create Job"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}

export function AdminJobsView() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;

  return (
    <AdminShell
      title="Jobs Management"
      description="Create, schedule, publish, and monitor job expirations."
    >
      <WidgetBoundary
        fallback={<Skeleton className="h-80 w-full rounded-xl" />}
        errorTitle="Unable to load jobs"
      >
        <JobsContent />
      </WidgetBoundary>
    </AdminShell>
  );
}
