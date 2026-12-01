import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JobDetailClient } from "@/components/jobs/job-detail-client";
import { getApiBaseUrl } from "@/lib/env";
import type { JobDetail } from "@/types/portal";

export const revalidate = 60;

async function getJobServerSide(slug: string): Promise<JobDetail | null> {
  try {
    const res = await fetch(
      `${getApiBaseUrl()}/api/v1/jobs/${encodeURIComponent(slug)}`,
      { next: { revalidate: 60 } }
    );
    if (!res.ok) return null;
    return (await res.json()) as JobDetail;
  } catch {
    return null;
  }
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

const EMPLOYMENT_TYPE_MAP: Record<string, string> = {
  FULL_TIME: "FULL_TIME",
  PART_TIME: "PART_TIME",
  CONTRACT: "CONTRACTOR",
  INTERNSHIP: "INTERN",
  FREELANCE: "OTHER",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const job = await getJobServerSide(slug);
  if (!job) {
    return { title: "Job Not Found | TechSphere" };
  }
  const plainDesc = stripHtml(job.description_html).slice(0, 155);
  return {
    title: `${job.title} at ${job.company.name} | TechSphere`,
    description: plainDesc,
    openGraph: {
      title: `${job.title} — ${job.company.name}`,
      description: plainDesc,
      type: "article",
    },
  };
}

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const job = await getJobServerSide(slug);
  if (!job) {
    notFound();
  }

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org/",
    "@type": "JobPosting",
    title: job.title,
    description: job.description_html,
    datePosted: job.published_at ?? undefined,
    validThrough: job.expires_at ?? undefined,
    employmentType: EMPLOYMENT_TYPE_MAP[job.job_type] ?? "OTHER",
    hiringOrganization: {
      "@type": "Organization",
      name: job.company.name,
      ...(job.company.logo_url ? { logo: job.company.logo_url } : {}),
    },
    ...(job.work_mode === "REMOTE"
      ? { jobLocationType: "TELECOMMUTE" }
      : job.location
        ? {
            jobLocation: {
              "@type": "Place",
              address: { "@type": "PostalAddress", addressLocality: job.location },
            },
          }
        : {}),
    ...(job.is_salary_visible &&
    (job.salary_min !== null || job.salary_max !== null)
      ? {
          baseSalary: {
            "@type": "MonetaryAmount",
            currency: job.salary_currency ?? "NPR",
            value: {
              "@type": "QuantitativeValue",
              ...(job.salary_min !== null ? { minValue: job.salary_min } : {}),
              ...(job.salary_max !== null ? { maxValue: job.salary_max } : {}),
              unitText: "MONTH",
            },
          },
        }
      : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <JobDetailClient job={job} />
    </>
  );
}
