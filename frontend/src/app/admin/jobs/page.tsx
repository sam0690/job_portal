"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BriefcaseIcon,
  ExternalLinkIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { AdminNav } from "@/components/admin/admin-nav";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  createAdminJob,
  deleteAdminJob,
  fetchAdminCompanies,
  fetchAdminJobs,
  transitionAdminJob,
  updateAdminJob,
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

function AdminJobsContent() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<AdminJobDetail | null>(null);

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
  const [isSalaryVisible, setIsSalaryVisible] = useState(false);
  const [isFeatured, setIsFeatured] = useState(false);
  const [publishNow, setPublishNow] = useState(true);
  const [descriptionHtml, setDescriptionHtml] = useState("<p></p>");
  const [requirementsHtml, setRequirementsHtml] = useState("");
  const [responsibilitiesHtml, setResponsibilitiesHtml] = useState("");
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([]);

  const jobsQuery = useQuery({
    queryKey: ["admin-jobs", statusFilter],
    queryFn: () => fetchAdminJobs(1, statusFilter || undefined),
    enabled: isAuthenticated,
    retry: false,
  });

  const companiesQuery = useQuery({
    queryKey: ["admin-companies"],
    queryFn: () => fetchAdminCompanies(1),
    enabled: isAuthenticated,
  });

  const categoriesQuery = useQuery({
    queryKey: ["job-categories"],
    queryFn: () => fetchJobCategories(),
  });

  const skillsQuery = useQuery({
    queryKey: ["skills-catalog"],
    queryFn: () => searchSkills(),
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
    setIsSalaryVisible(false);
    setIsFeatured(false);
    setPublishNow(true);
    setDescriptionHtml("<p></p>");
    setRequirementsHtml("");
    setResponsibilitiesHtml("");
    setSelectedSkillIds([]);
    setShowForm(true);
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
    setSalaryMin(job.salary_min !== null ? String(job.salary_min) : "");
    setSalaryMax(job.salary_max !== null ? String(job.salary_max) : "");
    setIsSalaryVisible(job.is_salary_visible);
    setIsFeatured(job.is_featured);
    setDescriptionHtml(job.description_html);
    setRequirementsHtml(job.requirements_html ?? "");
    setResponsibilitiesHtml(job.responsibilities_html ?? "");
    setSelectedSkillIds((job.skill_items ?? []).map((s) => s.id));
    setShowForm(true);
  }

  function toggleSkill(skillId: string) {
    setSelectedSkillIds((prev) =>
      prev.includes(skillId)
        ? prev.filter((id) => id !== skillId)
        : [...prev, skillId]
    );
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const base = {
        title: title.trim(),
        company_id: companyId,
        category_id: categoryId || null,
        description_html: descriptionHtml,
        requirements_html: requirementsHtml.trim() || null,
        responsibilities_html: responsibilitiesHtml.trim() || null,
        location: location.trim() || null,
        work_mode: workMode,
        job_type: jobType,
        experience_level: experienceLevel,
        salary_min: salaryMin ? Number(salaryMin) : null,
        salary_max: salaryMax ? Number(salaryMax) : null,
        is_salary_visible: isSalaryVisible,
        is_featured: isFeatured,
        skill_ids: selectedSkillIds,
      };
      if (editing) {
        return updateAdminJob(editing.id, base);
      }
      return createAdminJob({
        ...base,
        status: publishNow ? "PUBLISHED" : "DRAFT",
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-jobs"] });
      setShowForm(false);
      toast.success(editing ? "Job updated" : "Job created");
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : "Failed to save job"),
  });

  const transitionMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: JobStatus }) =>
      transitionAdminJob(id, { status }),
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-jobs"] });
      toast.success(`Job transitioned to ${vars.status}`);
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError ? err.message : "Failed to update job status"
      ),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAdminJob(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-jobs"] });
      toast.success("Job deleted");
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError ? err.message : "Failed to delete job"
      ),
  });

  const statusTone = (status: JobStatus) => {
    if (status === "PUBLISHED") return "success";
    if (status === "SCHEDULED") return "info";
    if (status === "EXPIRED" || status === "ARCHIVED") return "neutral";
    return "warning";
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageHeader
          title="Manage Jobs"
          description="Create, edit, publish, and archive job vacancies."
        />
        <Button onClick={openCreate}>
          <PlusIcon className="mr-1.5 size-4" aria-hidden="true" />
          New Job
        </Button>
      </div>
      <AdminNav />

      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Filter jobs by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-card px-3 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="SCHEDULED">Scheduled</option>
          <option value="PUBLISHED">Published</option>
          <option value="EXPIRED">Expired</option>
          <option value="ARCHIVED">Archived</option>
        </select>
      </div>

      {showForm ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {editing ? `Edit: ${editing.title}` : "Create Job Posting"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-4 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                saveMutation.mutate();
              }}
            >
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="job-title">Job Title *</Label>
                <Input
                  id="job-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Senior Backend Engineer"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="job-company">Company *</Label>
                <select
                  id="job-company"
                  required
                  value={companyId}
                  onChange={(e) => setCompanyId(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">Select company...</option>
                  {companiesQuery.data?.items.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="job-category">Category</Label>
                <select
                  id="job-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">Uncategorized</option>
                  {categoriesQuery.data?.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="job-location">Location</Label>
                <Input
                  id="job-location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Kathmandu / Remote"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1.5">
                  <Label htmlFor="job-work-mode">Mode</Label>
                  <select
                    id="job-work-mode"
                    value={workMode}
                    onChange={(e) => setWorkMode(e.target.value as WorkMode)}
                    className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="ONSITE">On-site</option>
                    <option value="HYBRID">Hybrid</option>
                    <option value="REMOTE">Remote</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="job-type">Type</Label>
                  <select
                    id="job-type"
                    value={jobType}
                    onChange={(e) => setJobType(e.target.value as JobType)}
                    className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="FULL_TIME">Full-time</option>
                    <option value="PART_TIME">Part-time</option>
                    <option value="CONTRACT">Contract</option>
                    <option value="INTERNSHIP">Internship</option>
                    <option value="FREELANCE">Freelance</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="job-exp">Level</Label>
                  <select
                    id="job-exp"
                    value={experienceLevel}
                    onChange={(e) =>
                      setExperienceLevel(e.target.value as ExperienceLevel)
                    }
                    className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="ENTRY">Entry</option>
                    <option value="MID">Mid</option>
                    <option value="SENIOR">Senior</option>
                    <option value="LEAD">Lead</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="job-sal-min">Salary Min (NPR)</Label>
                <Input
                  id="job-sal-min"
                  type="number"
                  min={0}
                  value={salaryMin}
                  onChange={(e) => setSalaryMin(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="job-sal-max">Salary Max (NPR)</Label>
                <Input
                  id="job-sal-max"
                  type="number"
                  min={0}
                  value={salaryMax}
                  onChange={(e) => setSalaryMax(e.target.value)}
                />
              </div>

              <div className="flex flex-wrap items-center gap-6 sm:col-span-2">
                <label className="inline-flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={isSalaryVisible}
                    onChange={(e) => setIsSalaryVisible(e.target.checked)}
                  />
                  Show salary publicly
                </label>
                <label className="inline-flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={isFeatured}
                    onChange={(e) => setIsFeatured(e.target.checked)}
                  />
                  Featured job
                </label>
                {!editing ? (
                  <label className="inline-flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={publishNow}
                      onChange={(e) => setPublishNow(e.target.checked)}
                    />
                    Publish immediately
                  </label>
                ) : null}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label>Description *</Label>
                <RichTextEditor
                  id="job-description"
                  value={descriptionHtml}
                  onChange={setDescriptionHtml}
                  placeholder="Role overview and impact..."
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label>Responsibilities</Label>
                <RichTextEditor
                  id="job-responsibilities"
                  value={responsibilitiesHtml}
                  onChange={setResponsibilitiesHtml}
                  placeholder="Key day-to-day responsibilities..."
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label>Requirements</Label>
                <RichTextEditor
                  id="job-requirements"
                  value={requirementsHtml}
                  onChange={setRequirementsHtml}
                  placeholder="Skills, experience, and qualifications..."
                />
              </div>

              {(skillsQuery.data ?? []).length > 0 ? (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Skills</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {skillsQuery.data?.map((skill) => {
                      const active = selectedSkillIds.includes(skill.id);
                      return (
                        <button
                          key={skill.id}
                          type="button"
                          onClick={() => toggleSkill(skill.id)}
                          className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                              : "bg-card text-muted-foreground hover:bg-muted"
                          }`}
                        >
                          {skill.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="flex items-center gap-2 sm:col-span-2">
                <Button type="submit" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? "Saving..." : "Save Job"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowForm(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {jobsQuery.isLoading ? (
        <CardListSkeleton count={3} />
      ) : jobsQuery.isError ? (
        <ErrorBanner
          message="Failed to load admin jobs."
          onRetry={() => jobsQuery.refetch()}
        />
      ) : (jobsQuery.data?.items ?? []).length === 0 ? (
        <EmptyState
          icon={BriefcaseIcon}
          title="No jobs created yet"
          description="Create your first job posting to publish it on the job board."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {jobsQuery.data?.items.map((job) => (
            <div
              key={job.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-4 text-sm"
            >
              <div>
                <div className="flex items-center gap-2">
                  <p className="font-medium">{job.title}</p>
                  <StatusBadge
                    label={job.status}
                    tone={statusTone(job.status)}
                  />
                  {job.status === "PUBLISHED" ? (
                    <Link
                      href={`/jobs/${job.slug}`}
                      className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                    >
                      View
                      <ExternalLinkIcon className="size-3" aria-hidden="true" />
                    </Link>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">
                  {job.company.name} · {job.work_mode} · {job.job_type} ·{" "}
                  {job.views_count ?? 0} views
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {job.status === "DRAFT" || job.status === "EXPIRED" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={transitionMutation.isPending}
                    onClick={() =>
                      transitionMutation.mutate({
                        id: job.id,
                        status: "PUBLISHED",
                      })
                    }
                  >
                    Publish
                  </Button>
                ) : null}
                {job.status === "PUBLISHED" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={transitionMutation.isPending}
                    onClick={() =>
                      transitionMutation.mutate({
                        id: job.id,
                        status: "ARCHIVED",
                      })
                    }
                  >
                    Archive
                  </Button>
                ) : null}
                {job.status === "ARCHIVED" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={transitionMutation.isPending}
                    onClick={() =>
                      transitionMutation.mutate({
                        id: job.id,
                        status: "DRAFT",
                      })
                    }
                  >
                    Restore to Draft
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openEdit(job)}
                >
                  <PencilIcon className="mr-1 size-3.5" aria-hidden="true" />
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(job.id)}
                >
                  <Trash2Icon
                    className="size-3.5 text-destructive"
                    aria-hidden="true"
                  />
                  <span className="sr-only">Delete</span>
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminJobsPage() {
  return (
    <RequireAuth requireAdmin requirePermission="jobs:write">
      <AdminJobsContent />
    </RequireAuth>
  );
}
