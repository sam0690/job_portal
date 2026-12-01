import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeftIcon,
  BriefcaseIcon,
  Building2Icon,
  GlobeIcon,
  MapPinIcon,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { getApiBaseUrl } from "@/lib/env";
import type { CompanyPublicDetail } from "@/types/portal";

export const revalidate = 60;

async function getCompanyServerSide(
  slug: string
): Promise<CompanyPublicDetail | null> {
  try {
    const res = await fetch(
      `${getApiBaseUrl()}/api/v1/companies/${encodeURIComponent(slug)}`,
      { next: { revalidate: 60 } }
    );
    if (!res.ok) return null;
    return (await res.json()) as CompanyPublicDetail;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const company = await getCompanyServerSide(slug);
  if (!company) {
    return { title: "Company Not Found | TechSphere" };
  }
  return {
    title: `${company.name} — Open Roles & Profile | TechSphere`,
    description:
      company.description?.slice(0, 155) ??
      `Explore open roles and company details for ${company.name}.`,
  };
}

export default async function CompanyProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const company = await getCompanyServerSide(slug);
  if (!company) {
    notFound();
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-10 sm:px-6">
      <Link
        href="/jobs"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden="true" />
        Back to job board
      </Link>

      <div className="flex flex-wrap items-start gap-5 border-b pb-6">
        {company.logo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={company.logo_url}
            alt={`${company.name} logo`}
            className="size-16 rounded-lg border bg-card object-contain p-1.5"
          />
        ) : (
          <div className="flex size-16 items-center justify-center rounded-lg border bg-muted">
            <Building2Icon
              className="size-8 text-muted-foreground"
              aria-hidden="true"
            />
          </div>
        )}

        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {company.name}
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {company.industry ? <span>{company.industry}</span> : null}
            {company.location ? (
              <span className="inline-flex items-center gap-1">
                <MapPinIcon className="size-4" aria-hidden="true" />
                {company.location}
              </span>
            ) : null}
            {company.website_url ? (
              <a
                href={company.website_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                <GlobeIcon className="size-4" aria-hidden="true" />
                Website
              </a>
            ) : null}
          </div>
        </div>
      </div>

      {company.description ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">About {company.name}</CardTitle>
          </CardHeader>
          <CardContent className="whitespace-pre-line text-sm text-muted-foreground">
            {company.description}
          </CardContent>
        </Card>
      ) : null}

      <div className="space-y-3">
        <h2 className="text-lg font-semibold">
          Open Positions ({company.open_jobs.length})
        </h2>
        {company.open_jobs.length === 0 ? (
          <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
            No open positions at {company.name} right now.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {company.open_jobs.map((job) => (
              <article
                key={job.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/jobs/${job.slug}`}
                      className="font-semibold hover:text-primary"
                    >
                      {job.title}
                    </Link>
                    {job.is_featured ? (
                      <StatusBadge label="Featured" tone="info" />
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    {job.location ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPinIcon className="size-3.5" aria-hidden="true" />
                        {job.location}
                      </span>
                    ) : null}
                    <span className="inline-flex items-center gap-1">
                      <BriefcaseIcon className="size-3.5" aria-hidden="true" />
                      {job.job_type} · {job.work_mode} · {job.experience_level}
                    </span>
                  </div>
                </div>
                <Link
                  href={`/jobs/${job.slug}`}
                  className="inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium hover:bg-muted"
                >
                  View Role
                </Link>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
