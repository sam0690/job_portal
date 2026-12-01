"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { RequireAuth } from "@/components/auth/require-auth";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import type { PreferredJobType } from "@/types/candidate";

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
  description: z.string().max(4000).optional(),
});

type ExperienceFormValues = z.infer<typeof experienceSchema>;

function parseOptionalInt(val?: string): number | null {
  if (!val || !val.trim()) return null;
  const parsed = Number.parseInt(val.trim(), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function ProfileContent() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [skillFilter, setSkillFilter] = useState("");

  const profileQuery = useQuery({
    queryKey: ["candidate-profile"],
    queryFn: () => fetchMyProfile(),
    enabled: isAuthenticated,
  });

  const skillsQuery = useQuery({
    queryKey: ["skills", skillFilter],
    queryFn: () => searchSkills(skillFilter || undefined),
  });

  const profileForm = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      headline: "",
      summary: "",
      location: "",
      years_of_experience: "",
      expected_salary_min: "",
      expected_salary_max: "",
      preferred_job_type: "",
      linkedin_url: "",
      portfolio_url: "",
      is_open_to_work: true,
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

  useEffect(() => {
    const p = profileQuery.data;
    if (!p) return;
    profileForm.reset({
      headline: p.headline ?? "",
      summary: p.summary ?? "",
      location: p.location ?? "",
      years_of_experience:
        p.years_of_experience !== null ? String(p.years_of_experience) : "",
      expected_salary_min:
        p.expected_salary_min !== null ? String(p.expected_salary_min) : "",
      expected_salary_max:
        p.expected_salary_max !== null ? String(p.expected_salary_max) : "",
      preferred_job_type: p.preferred_job_type ?? "",
      linkedin_url: p.linkedin_url ?? "",
      portfolio_url: p.portfolio_url ?? "",
      is_open_to_work: p.is_open_to_work,
    });
  }, [profileQuery.data, profileForm]);

  const updateProfileMutation = useMutation({
    mutationFn: (values: ProfileFormValues) =>
      updateMyProfile({
        headline: values.headline?.trim() || null,
        summary: values.summary?.trim() || null,
        location: values.location?.trim() || null,
        years_of_experience: parseOptionalInt(values.years_of_experience),
        expected_salary_min: parseOptionalInt(values.expected_salary_min),
        expected_salary_max: parseOptionalInt(values.expected_salary_max),
        preferred_job_type: (values.preferred_job_type ||
          null) as PreferredJobType | null,
        linkedin_url: values.linkedin_url?.trim() || null,
        portfolio_url: values.portfolio_url?.trim() || null,
        is_open_to_work: values.is_open_to_work,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["candidate-profile"], updated);
      toast.success("Profile updated");
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Failed to update profile");
    },
  });

  const addEduMutation = useMutation({
    mutationFn: (values: EducationFormValues) =>
      addEducation({
        institution: values.institution,
        degree: values.degree,
        field_of_study: values.field_of_study?.trim() || null,
        start_date: values.start_date,
        end_date: values.is_current ? null : values.end_date || null,
        is_current: values.is_current,
        description: values.description?.trim() || null,
      }),
    onSuccess: () => {
      eduForm.reset();
      void queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      toast.success("Education added");
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Failed to add education");
    },
  });

  const deleteEduMutation = useMutation({
    mutationFn: (educationId: string) => deleteEducation(educationId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      toast.success("Education removed");
    },
  });

  const addExpMutation = useMutation({
    mutationFn: (values: ExperienceFormValues) =>
      addExperience({
        company_name: values.company_name,
        job_title: values.job_title,
        location: values.location?.trim() || null,
        start_date: values.start_date,
        end_date: values.is_current ? null : values.end_date || null,
        is_current: values.is_current,
        description: values.description?.trim() || null,
      }),
    onSuccess: () => {
      expForm.reset();
      void queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      toast.success("Experience added");
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Failed to add experience");
    },
  });

  const deleteExpMutation = useMutation({
    mutationFn: (experienceId: string) => deleteExperience(experienceId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      toast.success("Experience removed");
    },
  });

  const skillsMutation = useMutation({
    mutationFn: (skillIds: string[]) => replaceCandidateSkills(skillIds),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["candidate-profile"] });
      toast.success("Skills updated");
    },
  });

  const profile = profileQuery.data;
  const selectedSkillIds = new Set(profile?.skills.map((s) => s.id) ?? []);

  function toggleSkill(skillId: string) {
    if (!profile) return;
    const next = new Set(selectedSkillIds);
    if (next.has(skillId)) {
      next.delete(skillId);
    } else {
      next.add(skillId);
    }
    skillsMutation.mutate(Array.from(next));
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Candidate Profile
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage your headline, career history, and skills.
          </p>
        </div>
        {profile && (
          <Badge variant="secondary">
            Completeness: {profile.profile_completeness}%
          </Badge>
        )}
      </div>

      <DashboardNav />

      <Card>
        <CardHeader>
          <CardTitle>Core Profile</CardTitle>
          <CardDescription>
            Visible to internal recruiters when you apply or enable outreach consent.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={profileForm.handleSubmit((v) => updateProfileMutation.mutate(v))}
            className="grid gap-4 md:grid-cols-2"
          >
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <Label htmlFor="headline">Headline</Label>
              <Input
                id="headline"
                placeholder="e.g. Senior Backend Engineer (Python / FastAPI)"
                {...profileForm.register("headline")}
              />
            </div>

            <div className="flex flex-col gap-1.5 md:col-span-2">
              <Label htmlFor="summary">Professional Summary</Label>
              <textarea
                id="summary"
                rows={4}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                placeholder="Brief summary of your background and goals..."
                {...profileForm.register("summary")}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="location">Location</Label>
              <Input
                id="location"
                placeholder="Kathmandu / Remote"
                {...profileForm.register("location")}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="years_of_experience">Years of Experience</Label>
              <Input
                id="years_of_experience"
                type="number"
                min={0}
                max={70}
                {...profileForm.register("years_of_experience")}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="expected_salary_min">Expected Salary Min</Label>
              <Input
                id="expected_salary_min"
                type="number"
                min={0}
                {...profileForm.register("expected_salary_min")}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="expected_salary_max">Expected Salary Max</Label>
              <Input
                id="expected_salary_max"
                type="number"
                min={0}
                {...profileForm.register("expected_salary_max")}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="preferred_job_type">Preferred Job Type</Label>
              <select
                id="preferred_job_type"
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                {...profileForm.register("preferred_job_type")}
              >
                <option value="">Any</option>
                <option value="FULL_TIME">Full-time</option>
                <option value="PART_TIME">Part-time</option>
                <option value="CONTRACT">Contract</option>
                <option value="INTERNSHIP">Internship</option>
                <option value="FREELANCE">Freelance</option>
              </select>
            </div>

            <div className="flex items-center gap-2 pt-6">
              <input
                id="is_open_to_work"
                type="checkbox"
                className="h-4 w-4"
                {...profileForm.register("is_open_to_work")}
              />
              <Label htmlFor="is_open_to_work">Open to work opportunities</Label>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="linkedin_url">LinkedIn URL</Label>
              <Input
                id="linkedin_url"
                placeholder="https://linkedin.com/in/username"
                {...profileForm.register("linkedin_url")}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="portfolio_url">Portfolio / GitHub URL</Label>
              <Input
                id="portfolio_url"
                placeholder="https://github.com/username"
                {...profileForm.register("portfolio_url")}
              />
            </div>

            <div className="md:col-span-2">
              <Button type="submit" disabled={updateProfileMutation.isPending}>
                {updateProfileMutation.isPending ? "Saving..." : "Save Profile"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Skills</CardTitle>
          <CardDescription>
            Select skills from the platform taxonomy ({selectedSkillIds.size} selected).
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Input
            placeholder="Filter skills..."
            value={skillFilter}
            onChange={(e) => setSkillFilter(e.target.value)}
            className="max-w-sm"
          />
          <div className="flex flex-wrap gap-2">
            {(skillsQuery.data ?? []).map((skill) => {
              const selected = selectedSkillIds.has(skill.id);
              return (
                <button
                  key={skill.id}
                  type="button"
                  onClick={() => toggleSkill(skill.id)}
                  disabled={skillsMutation.isPending}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    selected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:bg-muted"
                  }`}
                >
                  {skill.name}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Work Experience</CardTitle>
            <CardDescription>Add past and current roles.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-3">
              {(profile?.experiences ?? []).map((exp) => (
                <div
                  key={exp.id}
                  className="flex items-start justify-between gap-3 rounded-md border p-3 text-sm"
                >
                  <div>
                    <div className="font-medium">{exp.job_title}</div>
                    <div className="text-muted-foreground">
                      {exp.company_name}
                      {exp.location ? ` · ${exp.location}` : ""}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {exp.start_date} — {exp.is_current ? "Present" : (exp.end_date ?? "")}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => deleteExpMutation.mutate(exp.id)}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>

            <form
              onSubmit={expForm.handleSubmit((v) => addExpMutation.mutate(v))}
              className="flex flex-col gap-3 border-t pt-4"
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <Input placeholder="Job Title *" {...expForm.register("job_title")} />
                <Input placeholder="Company *" {...expForm.register("company_name")} />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input type="date" {...expForm.register("start_date")} />
                <Input type="date" {...expForm.register("end_date")} />
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" {...expForm.register("is_current")} />
                Currently working here
              </label>
              <Button type="submit" size="sm" disabled={addExpMutation.isPending}>
                Add Experience
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Education</CardTitle>
            <CardDescription>Add degrees and certifications.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-3">
              {(profile?.educations ?? []).map((edu) => (
                <div
                  key={edu.id}
                  className="flex items-start justify-between gap-3 rounded-md border p-3 text-sm"
                >
                  <div>
                    <div className="font-medium">{edu.degree}</div>
                    <div className="text-muted-foreground">
                      {edu.institution}
                      {edu.field_of_study ? ` · ${edu.field_of_study}` : ""}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {edu.start_date} — {edu.is_current ? "Present" : (edu.end_date ?? "")}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => deleteEduMutation.mutate(edu.id)}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>

            <form
              onSubmit={eduForm.handleSubmit((v) => addEduMutation.mutate(v))}
              className="flex flex-col gap-3 border-t pt-4"
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <Input placeholder="Institution *" {...eduForm.register("institution")} />
                <Input placeholder="Degree *" {...eduForm.register("degree")} />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input type="date" {...eduForm.register("start_date")} />
                <Input type="date" {...eduForm.register("end_date")} />
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" {...eduForm.register("is_current")} />
                Currently studying here
              </label>
              <Button type="submit" size="sm" disabled={addEduMutation.isPending}>
                Add Education
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <RequireAuth>
      <ProfileContent />
    </RequireAuth>
  );
}
