"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  BriefcaseIcon,
  GraduationCapIcon,
  LinkIcon,
  MapPinIcon,
  PencilIcon,
  PlusIcon,
  SparklesIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { CandidateShell } from "@/features/candidate-dashboard/components/candidate-shell";
import { WidgetBoundary } from "@/features/shared/components/widget-boundary";
import { ApiError } from "@/lib/api-client";
import {
  addEducation,
  addExperience,
  deleteEducation,
  deleteExperience,
  fetchMyProfile,
  replaceCandidateSkills,
  searchSkills,
  updateMyProfile,
} from "@/lib/candidate-client";
import type { CandidateProfileUpdatePayload, PreferredJobType } from "@/types/candidate";

const profileSchema = z.object({
  headline: z.string().max(200).optional(),
  summary: z.string().max(5000).optional(),
  location: z.string().max(150).optional(),
  years_of_experience: z.string().optional(),
  expected_salary_min: z.string().optional(),
  expected_salary_max: z.string().optional(),
  preferred_job_type: z
    .enum(["", "FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP", "FREELANCE"])
    .optional(),
  linkedin_url: z.string().max(300).optional(),
  portfolio_url: z.string().max(300).optional(),
  is_open_to_work: z.boolean(),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

const educationSchema = z.object({
  institution: z.string().min(1, "Institution is required").max(200),
  degree: z.string().min(1, "Degree is required").max(150),
  field_of_study: z.string().max(150).optional(),
  start_date: z.string().min(1, "Start date is required"),
  end_date: z.string().optional(),
  is_current: z.boolean(),
  description: z.string().max(2000).optional(),
});

type EducationFormValues = z.infer<typeof educationSchema>;

const experienceSchema = z.object({
  company_name: z.string().min(1, "Company name is required").max(200),
  job_title: z.string().min(1, "Job title is required").max(150),
  location: z.string().max(150).optional(),
  start_date: z.string().min(1, "Start date is required"),
  end_date: z.string().optional(),
  is_current: z.boolean(),
  description: z.string().max(3000).optional(),
});

type ExperienceFormValues = z.infer<typeof experienceSchema>;

function ProfileContent() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const profileQuery = useSuspenseQuery({
    queryKey: ["candidate-profile"],
    queryFn: () => fetchMyProfile(),
  });
  const profile = profileQuery.data;

  const [editInfoOpen, setEditInfoOpen] = useState(false);
  const [editSummaryOpen, setEditSummaryOpen] = useState(false);
  const [addExpOpen, setAddExpOpen] = useState(false);
  const [addEduOpen, setAddEduOpen] = useState(false);
  const [skillSearch, setSkillSearch] = useState("");

  const skillsCatalogQuery = useQuery({
    queryKey: ["skills-search", skillSearch],
    queryFn: () => searchSkills(skillSearch),
  });

  const infoForm = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    values: {
      headline: profile.headline ?? "",
      summary: profile.summary ?? "",
      location: profile.location ?? "",
      years_of_experience:
        profile.years_of_experience !== null
          ? String(profile.years_of_experience)
          : "",
      expected_salary_min:
        profile.expected_salary_min !== null
          ? String(profile.expected_salary_min)
          : "",
      expected_salary_max:
        profile.expected_salary_max !== null
          ? String(profile.expected_salary_max)
          : "",
      preferred_job_type: profile.preferred_job_type ?? "",
      linkedin_url: profile.linkedin_url ?? "",
      portfolio_url: profile.portfolio_url ?? "",
      is_open_to_work: profile.is_open_to_work,
    },
  });

  const expForm = useForm<ExperienceFormValues>({
    resolver: zodResolver(experienceSchema),
    defaultValues: {
      company_name: "",
      job_title: "",
      location: "",
      start_date: "",
      end_date: "",
      is_current: false,
      description: "",
    },
  });

  const eduForm = useForm<EducationFormValues>({
    resolver: zodResolver(educationSchema),
    defaultValues: {
      institution: "",
      degree: "",
      field_of_study: "",
      start_date: "",
      end_date: "",
      is_current: false,
      description: "",
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: (payload: CandidateProfileUpdatePayload) =>
      updateMyProfile(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(["candidate-profile"], updated);
      setEditInfoOpen(false);
      setEditSummaryOpen(false);
      toast.success("Profile updated");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to update profile"
      );
    },
  });

  const addExpMutation = useMutation({
    mutationFn: (values: ExperienceFormValues) =>
      addExperience({
        company_name: values.company_name,
        job_title: values.job_title,
        location: values.location?.trim() || null,
        start_date: values.start_date,
        end_date: values.is_current ? null : values.end_date?.trim() || null,
        is_current: values.is_current,
        description: values.description?.trim() || null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      expForm.reset();
      setAddExpOpen(false);
      toast.success("Experience added");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to add experience"
      );
    },
  });

  const deleteExpMutation = useMutation({
    mutationFn: (id: string) => deleteExperience(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      toast.success("Experience removed");
    },
  });

  const addEduMutation = useMutation({
    mutationFn: (values: EducationFormValues) =>
      addEducation({
        institution: values.institution,
        degree: values.degree,
        field_of_study: values.field_of_study?.trim() || null,
        start_date: values.start_date,
        end_date: values.is_current ? null : values.end_date?.trim() || null,
        is_current: values.is_current,
        description: values.description?.trim() || null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      eduForm.reset();
      setAddEduOpen(false);
      toast.success("Education added");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to add education"
      );
    },
  });

  const deleteEduMutation = useMutation({
    mutationFn: (id: string) => deleteEducation(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      toast.success("Education removed");
    },
  });

  const skillsMutation = useMutation({
    mutationFn: (skillIds: string[]) => replaceCandidateSkills(skillIds),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      toast.success("Skills updated");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to update skills"
      );
    },
  });

  function buildPayload(values: ProfileFormValues): CandidateProfileUpdatePayload {
    return {
      headline: values.headline?.trim() || null,
      summary: values.summary?.trim() || null,
      location: values.location?.trim() || null,
      years_of_experience: values.years_of_experience
        ? Number(values.years_of_experience)
        : null,
      expected_salary_min: values.expected_salary_min
        ? Number(values.expected_salary_min)
        : null,
      expected_salary_max: values.expected_salary_max
        ? Number(values.expected_salary_max)
        : null,
      preferred_job_type:
        (values.preferred_job_type as PreferredJobType) || null,
      linkedin_url: values.linkedin_url?.trim() || null,
      portfolio_url: values.portfolio_url?.trim() || null,
      is_open_to_work: values.is_open_to_work,
    };
  }

  const missingSections: Array<{ label: string; onClick: () => void }> = [];
  if (!profile.headline || !profile.location) {
    missingSections.push({
      label: "Add Headline & Location",
      onClick: () => setEditInfoOpen(true),
    });
  }
  if (!profile.summary) {
    missingSections.push({
      label: "Write Summary",
      onClick: () => setEditSummaryOpen(true),
    });
  }
  if (profile.experiences.length === 0) {
    missingSections.push({
      label: "Add Experience",
      onClick: () => setAddExpOpen(true),
    });
  }
  if (profile.skills.length === 0) {
    missingSections.push({
      label: "Add Skills",
      onClick: () =>
        document.getElementById("profile-skills-card")?.scrollIntoView({ behavior: "smooth" }),
    });
  }

  const currentSkillIds = new Set(profile.skills.map((s) => s.id));
  const availableSkills = (skillsCatalogQuery.data ?? []).filter(
    (s) => !currentSkillIds.has(s.id)
  );

  return (
    <div className="space-y-6">
      {/* Top Profile Header Card */}
      <Card className="border-border bg-card">
        <CardContent className="flex flex-col gap-4 py-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-foreground">
                  {user?.full_name}
                </h2>
                <StatusBadge
                  label={profile.is_open_to_work ? "Open to Work" : "Not Looking"}
                  tone={profile.is_open_to_work ? "success" : "neutral"}
                />
              </div>
              <p className="text-sm text-muted-foreground">
                {profile.headline ?? "Add a professional headline to stand out"}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-muted-foreground">
                {profile.location ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPinIcon className="size-3.5" />
                    {profile.location}
                  </span>
                ) : null}
                {profile.years_of_experience !== null ? (
                  <span>{profile.years_of_experience} yrs experience</span>
                ) : null}
                {profile.preferred_job_type ? (
                  <span>{profile.preferred_job_type.replace("_", " ")}</span>
                ) : null}
              </div>
            </div>

            <Button size="sm" onClick={() => setEditInfoOpen(true)}>
              <PencilIcon className="size-3.5" />
              Edit Profile Info
            </Button>
          </div>

          <div className="space-y-2 border-t border-border pt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground">
                Profile Completeness
              </span>
              <span className="font-semibold text-primary">
                {profile.profile_completeness}%
              </span>
            </div>
            <Progress value={profile.profile_completeness} className="h-2" />
            {missingSections.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-xs text-muted-foreground">
                  Quick boost:
                </span>
                {missingSections.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40"
                  >
                    <SparklesIcon className="size-3 text-primary" />
                    {item.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 2/3 Column */}
        <div className="space-y-6 lg:col-span-8">
          {/* Summary Card */}
          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle>Career Summary</CardTitle>
                  <CardDescription>
                    Brief overview shown to hiring managers.
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setEditSummaryOpen(true)}
                >
                  <PencilIcon className="size-3.5" />
                  Edit
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {profile.summary ? (
                <p className="text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                  {profile.summary}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No career summary yet. Add a short pitch highlighting your key strengths.
                </p>
              )}
            </CardContent>
          </Card>

          {/* Experience Timeline Card */}
          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BriefcaseIcon className="size-4 text-primary" />
                  <div>
                    <CardTitle>Work Experience</CardTitle>
                    <CardDescription>
                      Roles, companies, and impact timeline.
                    </CardDescription>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAddExpOpen(true)}
                >
                  <PlusIcon className="size-3.5" />
                  Add Role
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {profile.experiences.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                  No work experience added yet.
                </p>
              ) : (
                <ol className="space-y-4 border-l border-border pl-4">
                  {profile.experiences.map((exp) => (
                    <li key={exp.id} className="relative space-y-1">
                      <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-primary bg-background" />
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            {exp.job_title}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {exp.company_name}
                            {exp.location ? ` · ${exp.location}` : ""} ·{" "}
                            {exp.start_date} –{" "}
                            {exp.is_current ? "Present" : exp.end_date ?? "N/A"}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Remove experience"
                          onClick={() => deleteExpMutation.mutate(exp.id)}
                        >
                          <Trash2Icon className="size-3.5 text-muted-foreground hover:text-rose-600" />
                        </Button>
                      </div>
                      {exp.description ? (
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {exp.description}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>

          {/* Education Timeline Card */}
          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <GraduationCapIcon className="size-4 text-primary" />
                  <div>
                    <CardTitle>Education</CardTitle>
                    <CardDescription>
                      Academic degrees and certifications.
                    </CardDescription>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAddEduOpen(true)}
                >
                  <PlusIcon className="size-3.5" />
                  Add Education
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {profile.educations.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                  No education entries added yet.
                </p>
              ) : (
                <ol className="space-y-4 border-l border-border pl-4">
                  {profile.educations.map((edu) => (
                    <li key={edu.id} className="relative space-y-1">
                      <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-primary bg-background" />
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            {edu.degree}
                            {edu.field_of_study ? ` in ${edu.field_of_study}` : ""}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {edu.institution} · {edu.start_date} –{" "}
                            {edu.is_current ? "Present" : edu.end_date ?? "N/A"}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Remove education"
                          onClick={() => deleteEduMutation.mutate(edu.id)}
                        >
                          <Trash2Icon className="size-3.5 text-muted-foreground hover:text-rose-600" />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right 1/3 Column */}
        <div className="space-y-6 lg:col-span-4">
          {/* Preferences & Links Card */}
          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <CardTitle>Job Preferences &amp; Links</CardTitle>
              <CardDescription>
                Salary expectations and external links.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex justify-between border-b border-border/60 pb-2">
                <span className="text-muted-foreground">Expected Salary</span>
                <span className="font-medium text-foreground">
                  {profile.expected_salary_min || profile.expected_salary_max
                    ? `NPR ${profile.expected_salary_min?.toLocaleString() ?? "0"} – ${profile.expected_salary_max?.toLocaleString() ?? "Any"}`
                    : "Not specified"}
                </span>
              </div>
              <div className="flex justify-between border-b border-border/60 pb-2">
                <span className="text-muted-foreground">Preferred Type</span>
                <span className="font-medium text-foreground">
                  {profile.preferred_job_type?.replace("_", " ") ?? "Any"}
                </span>
              </div>
              {profile.linkedin_url ? (
                <a
                  href={profile.linkedin_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-primary hover:underline"
                >
                  <LinkIcon className="size-3.5" />
                  LinkedIn Profile
                </a>
              ) : null}
              {profile.portfolio_url ? (
                <a
                  href={profile.portfolio_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-primary hover:underline"
                >
                  <LinkIcon className="size-3.5" />
                  Portfolio / GitHub
                </a>
              ) : null}
            </CardContent>
          </Card>

          {/* Skills Card */}
          <Card id="profile-skills-card" className="border-border bg-card">
            <CardHeader className="pb-3">
              <CardTitle>Skills</CardTitle>
              <CardDescription>
                Tag technical and domain skills for matching.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {profile.skills.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No skills selected yet.
                  </p>
                ) : (
                  profile.skills.map((skill) => (
                    <Badge
                      key={skill.id}
                      variant="secondary"
                      className="gap-1 pr-1"
                    >
                      <span>{skill.name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${skill.name}`}
                        onClick={() =>
                          skillsMutation.mutate(
                            profile.skills
                              .filter((s) => s.id !== skill.id)
                              .map((s) => s.id)
                          )
                        }
                        className="rounded-full p-0.5 hover:bg-muted"
                      >
                        <XIcon className="size-3" />
                      </button>
                    </Badge>
                  ))
                )}
              </div>

              <div className="space-y-2 border-t border-border pt-3">
                <Input
                  value={skillSearch}
                  onChange={(e) => setSkillSearch(e.target.value)}
                  placeholder="Search skills to add..."
                  className="h-8 text-xs"
                />
                {availableSkills.length > 0 ? (
                  <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                    {availableSkills.slice(0, 12).map((skill) => (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() =>
                          skillsMutation.mutate([
                            ...profile.skills.map((s) => s.id),
                            skill.id,
                          ])
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                      >
                        <PlusIcon className="size-3" />
                        {skill.name}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Edit Personal Info & Preferences Modal */}
      <Dialog open={editInfoOpen} onOpenChange={setEditInfoOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Profile Info &amp; Preferences</DialogTitle>
            <DialogDescription>
              Update your headline, availability, and compensation targets.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={infoForm.handleSubmit((values) =>
              updateProfileMutation.mutate(buildPayload(values))
            )}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="p-headline">Headline</Label>
              <Input
                id="p-headline"
                placeholder="e.g. Full-Stack TypeScript & Python Engineer"
                {...infoForm.register("headline")}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-location">Location</Label>
                <Input
                  id="p-location"
                  placeholder="Kathmandu, Nepal"
                  {...infoForm.register("location")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-years">Years of Experience</Label>
                <Input
                  id="p-years"
                  type="number"
                  min={0}
                  {...infoForm.register("years_of_experience")}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-sal-min">Min Expected Salary (NPR)</Label>
                <Input
                  id="p-sal-min"
                  type="number"
                  min={0}
                  {...infoForm.register("expected_salary_min")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-sal-max">Max Expected Salary (NPR)</Label>
                <Input
                  id="p-sal-max"
                  type="number"
                  min={0}
                  {...infoForm.register("expected_salary_max")}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="p-type">Preferred Job Type</Label>
              <select
                id="p-type"
                {...infoForm.register("preferred_job_type")}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="">Any</option>
                <option value="FULL_TIME">Full Time</option>
                <option value="PART_TIME">Part Time</option>
                <option value="CONTRACT">Contract</option>
                <option value="INTERNSHIP">Internship</option>
                <option value="FREELANCE">Freelance</option>
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-linkedin">LinkedIn URL</Label>
                <Input
                  id="p-linkedin"
                  placeholder="https://linkedin.com/in/..."
                  {...infoForm.register("linkedin_url")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-portfolio">Portfolio / GitHub URL</Label>
                <Input
                  id="p-portfolio"
                  placeholder="https://github.com/..."
                  {...infoForm.register("portfolio_url")}
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border p-3">
              <div>
                <p className="text-sm font-medium">Open to Work</p>
                <p className="text-xs text-muted-foreground">
                  Show recruiters you are actively exploring opportunities.
                </p>
              </div>
              <Switch
                checked={infoForm.watch("is_open_to_work")}
                onCheckedChange={(v) => infoForm.setValue("is_open_to_work", v)}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEditInfoOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={updateProfileMutation.isPending}
              >
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Summary Modal */}
      <Dialog open={editSummaryOpen} onOpenChange={setEditSummaryOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Career Summary</DialogTitle>
            <DialogDescription>
              Summarize your experience, key domains, and career goals.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={infoForm.handleSubmit((values) =>
              updateProfileMutation.mutate(buildPayload(values))
            )}
            className="space-y-4"
          >
            <textarea
              rows={6}
              {...infoForm.register("summary")}
              placeholder="Write a concise professional summary..."
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:border-ring focus:ring-2 focus:ring-ring/30 focus:outline-none"
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEditSummaryOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={updateProfileMutation.isPending}
              >
                Save Summary
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Experience Modal */}
      <Dialog open={addExpOpen} onOpenChange={setAddExpOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Work Experience</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={expForm.handleSubmit((v) => addExpMutation.mutate(v))}
            className="space-y-3"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Job Title *</Label>
                <Input {...expForm.register("job_title")} required />
              </div>
              <div className="space-y-1.5">
                <Label>Company *</Label>
                <Input {...expForm.register("company_name")} required />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Location</Label>
                <Input {...expForm.register("location")} />
              </div>
              <div className="space-y-1.5">
                <Label>Start Date *</Label>
                <Input type="date" {...expForm.register("start_date")} required />
              </div>
              <div className="space-y-1.5">
                <Label>End Date</Label>
                <Input
                  type="date"
                  disabled={expForm.watch("is_current")}
                  {...expForm.register("end_date")}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" {...expForm.register("is_current")} />
              I currently work here
            </label>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <textarea
                rows={3}
                {...expForm.register("description")}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAddExpOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={addExpMutation.isPending}>
                Add Role
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Education Modal */}
      <Dialog open={addEduOpen} onOpenChange={setAddEduOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Education</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={eduForm.handleSubmit((v) => addEduMutation.mutate(v))}
            className="space-y-3"
          >
            <div className="space-y-1.5">
              <Label>Institution *</Label>
              <Input {...eduForm.register("institution")} required />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Degree *</Label>
                <Input {...eduForm.register("degree")} required />
              </div>
              <div className="space-y-1.5">
                <Label>Field of Study</Label>
                <Input {...eduForm.register("field_of_study")} />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Start Date *</Label>
                <Input type="date" {...eduForm.register("start_date")} required />
              </div>
              <div className="space-y-1.5">
                <Label>End Date</Label>
                <Input
                  type="date"
                  disabled={eduForm.watch("is_current")}
                  {...eduForm.register("end_date")}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" {...eduForm.register("is_current")} />
              Currently studying here
            </label>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAddEduOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={addEduMutation.isPending}>
                Add Education
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-36 w-full rounded-xl" />
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <Skeleton className="h-36 w-full rounded-xl" />
          <Skeleton className="h-44 w-full rounded-xl" />
        </div>
        <div className="space-y-4 lg:col-span-4">
          <Skeleton className="h-44 w-full rounded-xl" />
          <Skeleton className="h-44 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function CandidateProfileView() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;

  return (
    <CandidateShell
      title="Candidate Profile"
      description="Manage your public career profile, work history, education, and skills."
    >
      <WidgetBoundary fallback={<ProfileSkeleton />} errorTitle="Unable to load profile">
        <ProfileContent />
      </WidgetBoundary>
    </CandidateShell>
  );
}
