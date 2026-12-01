import Link from "next/link";
import { BriefcaseIcon, Building2Icon, MapPinIcon } from "lucide-react";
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
    <article className="flex flex-col justify-between gap-4 rounded-lg border bg-card p-5 transition-colors hover:border-primary/40 sm:flex-row sm:items-center">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/jobs/${job.slug}`}
            className="text-base font-semibold tracking-tight text-foreground hover:text-primary"
          >
            {job.title}
          </Link>
          {job.is_featured ? <StatusBadge label="Featured" tone="info" /> : null}
          {job.status === "EXPIRED" ? (
            <StatusBadge label="Closed" tone="neutral" />
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Building2Icon className="size-3.5" aria-hidden="true" />
            {job.company.name}
          </span>
          {job.location ? (
            <span className="inline-flex items-center gap-1">
              <MapPinIcon className="size-3.5" aria-hidden="true" />
              {job.location}
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1">
            <BriefcaseIcon className="size-3.5" aria-hidden="true" />
            {JOB_TYPE_LABELS[job.job_type] ?? job.job_type} ·{" "}
            {WORK_MODE_LABELS[job.work_mode] ?? job.work_mode}
          </span>
        </div>

        {salaryText ? (
          <p className="text-xs font-medium text-foreground">{salaryText}</p>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Link
          href={`/jobs/${job.slug}`}
          className="inline-flex h-8 items-center justify-center rounded-md border px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
        >
          View Details
        </Link>
      </div>
    </article>
  );
}
