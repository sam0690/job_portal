import Link from "next/link";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckCircle2Icon,
  LockIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { JobSearchBar } from "@/components/jobs/job-search-bar";
import { Button } from "@/components/ui/button";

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

const CAPABILITIES = [
  {
    index: "01",
    title: "Staff-verified job board",
    description:
      "Every employer profile and open role is reviewed by TechSphere operations before publication—no duplicate listings, ghost roles, or unverified recruiters.",
    href: "/jobs",
    cta: "Explore open roles",
  },
  {
    index: "02",
    title: "Private PDF CV vault",
    description:
      "Store multiple tailored PDF resumes in private object storage with zero public URLs. Access uses short-lived presigned links under your explicit consent.",
    href: "/dashboard/cvs",
    cta: "Manage your CVs",
  },
  {
    index: "03",
    title: "Practical engineering courses",
    description:
      "Structured modules, downloadable study materials, and lesson progress tracking built to prepare you for production engineering interviews.",
    href: "/courses",
    cta: "Browse course catalog",
  },
] as const;

const READINESS_STEPS = [
  {
    step: "01",
    label: "Verify your email address",
    href: "/register",
    action: "Get started",
  },
  {
    step: "02",
    label: "Complete profile & canonical skills",
    href: "/dashboard/profile",
    action: "Open profile",
  },
  {
    step: "03",
    label: "Upload your default PDF CV",
    href: "/dashboard/cvs",
    action: "Upload CV",
  },
] as const;

export default function HomePage() {
  return (
    <div className="flex flex-col">
      {/* Screen 1: Editorial Hero */}
      <section className="border-b border-border bg-background py-14 sm:py-20 lg:py-24">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12">
          <div className="flex flex-col gap-6 lg:col-span-7">
            <div className="animate-enter">
              <p className="font-mono text-xs font-medium text-muted-foreground">
                Verified tech careers &amp; structured learning
              </p>
              <h1 className="mt-3 text-3xl font-normal tracking-[-0.035em] text-foreground sm:text-5xl sm:leading-[1.08]">
                Find verified engineering roles and build job-ready skills.
              </h1>
              <p className="mt-4 max-w-[58ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
                TechSphere connects candidates with vetted employers and practical
                technical courses—backed by private CV storage and transparent
                application tracking.
              </p>
            </div>

            <div className="animate-enter-delay-1">
              <JobSearchBar />
            </div>

            <div className="animate-enter-delay-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono text-muted-foreground">Popular:</span>
              {POPULAR_SKILLS.map((skill) => (
                <Link
                  key={skill}
                  href={`/jobs?q=${encodeURIComponent(skill)}`}
                  className="rounded-md border border-border bg-surface/60 px-2.5 py-1 font-medium text-foreground transition-all duration-150 hover:-translate-y-px hover:border-primary/40 hover:bg-surface"
                >
                  {skill}
                </Link>
              ))}
            </div>
          </div>

          {/* Right column: Authentic product architecture summary */}
          <div className="animate-enter-delay-1 lg:col-span-5">
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border bg-surface px-5 py-3">
                <span className="font-mono text-xs font-medium text-foreground">
                  Platform guarantee
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
                  Admin-curated
                </span>
              </div>

              <div className="divide-y divide-border">
                <Link
                  href="/jobs"
                  className="group flex items-start justify-between gap-4 px-5 py-4 transition-colors hover:bg-surface/50"
                >
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      Curated job directory
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      Reviewed vacancies with visible salary bands &amp; work modes.
                    </p>
                  </div>
                  <ArrowUpRightIcon
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground"
                    aria-hidden="true"
                  />
                </Link>

                <Link
                  href="/dashboard/cvs"
                  className="group flex items-start justify-between gap-4 px-5 py-4 transition-colors hover:bg-surface/50"
                >
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      Private CV control
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      Short-lived presigned PDF links; zero public resume scraping.
                    </p>
                  </div>
                  <LockIcon
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
                    aria-hidden="true"
                  />
                </Link>

                <Link
                  href="/courses"
                  className="group flex items-start justify-between gap-4 px-5 py-4 transition-colors hover:bg-surface/50"
                >
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      Structured technical courses
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      Free &amp; paid modules with lesson progress and study files.
                    </p>
                  </div>
                  <ArrowUpRightIcon
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Screen 2: Asymmetric Capabilities Split */}
      <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="flex flex-col gap-4 lg:col-span-5">
            <p className="font-mono text-xs font-medium text-muted-foreground">
              How TechSphere works
            </p>
            <h2 className="text-2xl font-normal tracking-[-0.03em] text-foreground sm:text-3xl">
              Built for signal, not volume.
            </h2>
            <p className="max-w-[44ch] text-base leading-relaxed text-muted-foreground">
              Every part of the platform is operated by internal staff—so
              candidates spend time on real opportunities and practical skills
              rather than filtering noise.
            </p>
            <div className="pt-2">
              <Button variant="outline" asChild>
                <Link href="/about">
                  Read platform architecture
                  <ArrowRightIcon className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>

          <div className="divide-y divide-border border-y border-border lg:col-span-7">
            {CAPABILITIES.map((item) => (
              <div
                key={item.index}
                className="group flex flex-col gap-3 py-6 sm:flex-row sm:items-start sm:justify-between sm:gap-8"
              >
                <div className="flex items-start gap-4">
                  <span className="mt-0.5 font-mono text-xs font-medium text-muted-foreground tabular-nums">
                    {item.index}
                  </span>
                  <div className="max-w-[50ch]">
                    <h3 className="text-lg font-medium tracking-[-0.015em] text-foreground">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                      {item.description}
                    </p>
                  </div>
                </div>
                <Link
                  href={item.href}
                  className="inline-flex shrink-0 items-center gap-1.5 self-start pl-8 text-sm font-medium text-foreground underline-offset-4 hover:underline sm:pl-0"
                >
                  {item.cta}
                  <ArrowRightIcon
                    className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Screen 3: Candidate Readiness & Privacy */}
      <section className="border-t border-border bg-surface py-16 sm:py-20">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 sm:px-6 md:grid-cols-2">
          <div className="flex flex-col gap-5">
            <p className="font-mono text-xs font-medium text-muted-foreground">
              Candidate privacy
            </p>
            <h2 className="text-2xl font-normal tracking-[-0.03em] text-foreground sm:text-3xl">
              Your career profile, completely under your control.
            </h2>
            <p className="max-w-[54ch] text-base leading-relaxed text-muted-foreground">
              Build a structured profile with your work history, education, and
              canonical skills. Keep your CVs private and decide explicitly
              whether recruiters can contact you.
            </p>
            <ul className="flex flex-col gap-2.5 text-sm text-foreground">
              <li className="flex items-center gap-2.5">
                <CheckCircle2Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>Verified PDF CV storage with short-lived access links</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>Append-only consent history for recruitment outreach</span>
              </li>
              <li className="flex items-center gap-2.5">
                <ShieldCheckIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>One-click account anonymization and data removal</span>
              </li>
            </ul>
            <div className="flex flex-wrap gap-3 pt-1">
              <Button size="lg" asChild>
                <Link href="/register">Create candidate account</Link>
              </Button>
              <Button variant="outline" size="lg" asChild>
                <Link href="/privacy">Privacy commitments</Link>
              </Button>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-6 sm:p-7">
            <div className="flex items-baseline justify-between border-b border-border pb-4">
              <div>
                <h3 className="text-base font-medium tracking-tight text-foreground">
                  Candidate readiness checklist
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Complete these steps in your dashboard to apply with one click.
                </p>
              </div>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                3 steps
              </span>
            </div>

            <ol className="mt-4 flex flex-col divide-y divide-border text-sm">
              {READINESS_STEPS.map((item) => (
                <li
                  key={item.step}
                  className="flex items-center justify-between gap-4 py-3.5"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                      {item.step}
                    </span>
                    <span className="font-medium text-foreground">
                      {item.label}
                    </span>
                  </div>
                  <Link
                    href={item.href}
                    className="shrink-0 text-xs font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {item.action}
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
    </div>
  );
}
