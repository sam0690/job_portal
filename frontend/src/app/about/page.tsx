import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRightIcon,
  BriefcaseIcon,
  CheckCircle2Icon,
  GraduationCapIcon,
  LockIcon,
  ShieldCheckIcon,
  TrendingUpIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "About",
  description:
    "Learn how TechSphere connects candidates with curated, verified job opportunities, private CV control, and practical career courses.",
};

const CORE_PILLARS = [
  {
    title: "Curated Job Portal",
    description:
      "Every vacancy is reviewed before publication so you spend time on real roles, not noise.",
    icon: BriefcaseIcon,
    highlights: [
      "Staff-vetted employers and verified job listings",
      "Transparent application status tracking from submission to review",
      "Private PDF CV vault with easy per-application selection",
    ],
  },
  {
    title: "Career-Focused Courses",
    description:
      "Structured, practical learning designed to help you build job-ready technical skills.",
    icon: GraduationCapIcon,
    highlights: [
      "Modular lessons focused on real-world engineering workflows",
      "Downloadable study materials and reference guides",
      "Built-in lesson progress tracking across free and paid courses",
    ],
  },
] as const;

const TRUST_VALUES = [
  {
    index: "01",
    title: "Internal Admin-Vetted Listings",
    description:
      "Our operations team reviews every company profile and job post—no duplicate spam, ghost listings, or unverified recruiters.",
    icon: ShieldCheckIcon,
  },
  {
    index: "02",
    title: "Privacy-First Data & Consent",
    description:
      "Your CVs are stored privately with zero public URLs, accessed only via short-lived links and your explicit outreach consent.",
    icon: LockIcon,
  },
  {
    index: "03",
    title: "End-to-End Career Growth",
    description:
      "Bridge the gap between learning and hiring—upskill with targeted courses and apply directly with one structured profile.",
    icon: TrendingUpIcon,
  },
] as const;

export default function AboutPage() {
  return (
    <div className="flex flex-col">
      {/* Hero Section */}
      <section className="border-b border-border bg-background py-14 sm:py-20">
        <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
          <div className="animate-enter max-w-3xl">
            <p className="font-mono text-xs font-medium text-muted-foreground">
              About TechSphere
            </p>
            <h1 className="mt-3 text-3xl font-normal tracking-[-0.035em] text-foreground sm:text-4xl lg:text-5xl lg:leading-[1.08]">
              Verified career opportunities and practical technical learning.
            </h1>
            <p className="mt-4 max-w-[60ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
              TechSphere connects candidates with curated, staff-verified job
              openings and structured career courses—built around transparency,
              candidate privacy, and measurable skill growth.
            </p>
          </div>
        </div>
      </section>

      {/* What We Offer */}
      <section className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="mb-8 flex flex-col gap-2">
          <p className="font-mono text-xs font-medium text-muted-foreground">
            Core pillars
          </p>
          <h2 className="text-2xl font-normal tracking-[-0.03em] text-foreground sm:text-3xl">
            What we offer
          </h2>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {CORE_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <Card key={pillar.title} className="justify-between">
                <CardHeader>
                  <div className="mb-2 flex size-10 items-center justify-center rounded-lg border border-border bg-surface text-primary">
                    <Icon className="size-5" aria-hidden="true" />
                  </div>
                  <CardTitle>
                    <h3 className="text-lg font-medium tracking-[-0.015em] text-foreground">
                      {pillar.title}
                    </h3>
                  </CardTitle>
                  <CardDescription className="text-sm leading-relaxed">
                    {pillar.description}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="flex flex-col gap-2.5 text-sm text-foreground">
                    {pillar.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <CheckCircle2Icon
                          className="mt-0.5 size-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <span className="leading-snug">{item}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Why Trust Us / Core Values Strip */}
      <section className="border-y border-border bg-surface py-12 sm:py-16">
        <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
          <div className="mb-8 flex flex-col gap-2">
            <p className="font-mono text-xs font-medium text-muted-foreground">
              Why trust us
            </p>
            <h2 className="text-2xl font-normal tracking-[-0.03em] text-foreground sm:text-3xl">
              Built for signal and candidate control
            </h2>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {TRUST_VALUES.map((value) => {
              const Icon = value.icon;
              return (
                <Card key={value.index} className="h-full">
                  <CardHeader>
                    <div className="mb-1 flex items-center justify-between">
                      <div className="flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-primary">
                        <Icon className="size-4" aria-hidden="true" />
                      </div>
                      <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                        {value.index}
                      </span>
                    </div>
                    <CardTitle className="pt-1">
                      <h3 className="text-base font-medium tracking-[-0.015em] text-foreground">
                        {value.title}
                      </h3>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm leading-relaxed text-muted-foreground">
                    {value.description}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* Actionable Bottom CTA */}
      <section className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="flex flex-col gap-6 rounded-xl border border-border bg-card p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="max-w-xl">
            <h2 className="text-xl font-normal tracking-[-0.025em] text-foreground sm:text-2xl">
              Ready to take the next step in your career?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Browse verified openings or sharpen your skills with structured
              technical courses.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Button size="lg" asChild>
              <Link href="/jobs">
                Browse Open Jobs
                <ArrowRightIcon className="size-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button variant="outline" size="lg" asChild>
              <Link href="/courses">Explore Courses</Link>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
