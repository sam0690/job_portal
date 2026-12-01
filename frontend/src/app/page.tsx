import Link from "next/link";
import {
  ArrowRightIcon,
  BriefcaseIcon,
  CheckCircle2Icon,
  FileTextIcon,
  GraduationCapIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { JobSearchBar } from "@/components/jobs/job-search-bar";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const POPULAR_SKILLS = [
  "Python",
  "TypeScript",
  "React",
  "Next.js",
  "FastAPI",
  "PostgreSQL",
  "UI/UX Design",
  "DevOps",
];

export default function HomePage() {
  return (
    <div className="flex flex-col">
      <section className="border-b bg-card py-14 sm:py-20">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 sm:px-6">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">
              Curated Careers &amp; Practical Learning
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-foreground sm:text-5xl">
              Find verified roles and build job-ready technical skills.
            </h1>
            <p className="mt-4 text-base text-muted-foreground sm:text-lg">
              TechSphere connects candidates with vetted employers and structured
              courses—backed by private CV control and transparent application
              tracking.
            </p>
          </div>

          <div className="max-w-3xl">
            <JobSearchBar />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground">Popular searches:</span>
            {POPULAR_SKILLS.map((skill) => (
              <Link
                key={skill}
                href={`/jobs?q=${encodeURIComponent(skill)}`}
                className="rounded-full border bg-background px-3 py-1 font-medium text-foreground transition-colors hover:border-primary hover:text-primary"
              >
                {skill}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid gap-6 md:grid-cols-3">
          <Card>
            <CardHeader>
              <BriefcaseIcon className="size-5 text-primary" aria-hidden="true" />
              <CardTitle>Curated Job Board</CardTitle>
              <CardDescription>
                Every vacancy is reviewed and published by TechSphere operations
                staff—no spam listings or unverified postings.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link
                href="/jobs"
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Explore open roles
                <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <FileTextIcon className="size-5 text-primary" aria-hidden="true" />
              <CardTitle>Private CV Management</CardTitle>
              <CardDescription>
                Upload multiple PDF CV versions to private storage, choose your
                default resume, and control recruitment outreach consent.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link
                href="/dashboard/cvs"
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Manage your CVs
                <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <GraduationCapIcon className="size-5 text-primary" aria-hidden="true" />
              <CardTitle>Skill-Focused Courses</CardTitle>
              <CardDescription>
                Structured modules, downloadable study resources, and progress
                tracking designed to prepare you for real engineering roles.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link
                href="/courses"
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Browse course catalog
                <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              </Link>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="border-t bg-card py-14">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-4 sm:px-6 md:grid-cols-2">
          <div className="flex flex-col gap-4">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Your career profile, completely under your control
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Build a structured profile with your work history, education, and
              canonical skills. Keep your CVs private and decide explicitly
              whether recruiters can contact you.
            </p>
            <ul className="flex flex-col gap-2 text-sm">
              <li className="flex items-center gap-2">
                <CheckCircle2Icon className="size-4 text-primary" aria-hidden="true" />
                <span>Verified PDF CV storage with short-lived access links</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2Icon className="size-4 text-primary" aria-hidden="true" />
                <span>Append-only consent history for recruitment outreach</span>
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheckIcon className="size-4 text-primary" aria-hidden="true" />
                <span>One-click account anonymization and data removal</span>
              </li>
            </ul>
            <div className="mt-2 flex flex-wrap gap-3">
              <Button asChild>
                <Link href="/register">Create Candidate Account</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/about">How TechSphere Works</Link>
              </Button>
            </div>
          </div>

          <div className="rounded-lg border bg-background p-6">
            <h3 className="text-sm font-semibold text-foreground">
              Candidate Readiness Checklist
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Complete these steps in your dashboard to apply with one click:
            </p>
            <ol className="mt-4 flex flex-col gap-3 text-sm">
              <li className="flex items-center justify-between rounded-md border px-3 py-2">
                <span>1. Verify your email address</span>
                <Link
                  href="/register"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Get started
                </Link>
              </li>
              <li className="flex items-center justify-between rounded-md border px-3 py-2">
                <span>2. Complete profile &amp; skills</span>
                <Link
                  href="/dashboard/profile"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Open profile
                </Link>
              </li>
              <li className="flex items-center justify-between rounded-md border px-3 py-2">
                <span>3. Upload your default PDF CV</span>
                <Link
                  href="/dashboard/cvs"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Upload CV
                </Link>
              </li>
            </ol>
          </div>
        </div>
      </section>
    </div>
  );
}
