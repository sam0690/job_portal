import Link from "next/link";
import { ArrowUpRightIcon, BriefcaseIcon, Building2Icon, MapPinIcon } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import type { JobSummary } from "@/types/portal";

const JOB_TYPE_LABELS: Record<string, string> = {
  FULL_TIME: "Full-time",
  PART_TIME: "Part-time",
  CONTRACT: "Contract",
  INTERNSHIP: "Internship",
  FREELANCE: "Freelance",
};

const WORK_MODE_LABELS: Record<string, string> = {
  ONSITE: "On-site",
  REMOTE: "Remote",
  HYBRID: "Hybrid",
};

export function JobCard({ job }: { job: JobSummary }) {
  const salaryText =
    job.is_salary_visible && (job.salary_min !== null || job.salary_max !== null)
      ? `${job.salary_currency ?? "NPR"} ${job.salary_min?.toLocaleString() ?? ""} – ${job.salary_max?.toLocaleString() ?? ""}`
      : null;

  return (
    <article className="group flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 sm:flex-row sm:items-center">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href={`/jobs/${job.slug}`}
            className="text-base font-medium tracking-[-0.015em] text-foreground transition-colors group-hover:text-primary hover:underline underline-offset-4"
          >
            {job.title}
          </Link>
          {job.is_featured ? <StatusBadge label="Featured" tone="info" /> : null}
          {job.status === "EXPIRED" ? (
            <StatusBadge label="Closed" tone="neutral" />
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground/85">
            <Building2Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            {job.company.name}
          </span>
          {job.location ? (
            <span className="inline-flex items-center gap-1.5">
              <MapPinIcon className="size-3.5" aria-hidden="true" />
              {job.location}
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1.5">
            <BriefcaseIcon className="size-3.5" aria-hidden="true" />
            {JOB_TYPE_LABELS[job.job_type] ?? job.job_type} ·{" "}
            {WORK_MODE_LABELS[job.work_mode] ?? job.work_mode}
          </span>
        </div>

        {salaryText ? (
          <p className="font-mono text-xs font-medium text-foreground tabular-nums">
            {salaryText}
          </p>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Link
          href={`/jobs/${job.slug}`}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-surface"
        >
          View details
          <ArrowUpRightIcon className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
