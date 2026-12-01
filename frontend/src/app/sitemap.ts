import type { MetadataRoute } from "next";
import { getApiBaseUrl } from "@/lib/env";
import type { JobSummary, PaginatedResponse } from "@/types/portal";

export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${siteUrl}/`, changeFrequency: "daily", priority: 1.0 },
    { url: `${siteUrl}/jobs`, changeFrequency: "hourly", priority: 0.9 },
    { url: `${siteUrl}/courses`, changeFrequency: "daily", priority: 0.8 },
    { url: `${siteUrl}/about`, changeFrequency: "monthly", priority: 0.5 },
  ];

  try {
    const res = await fetch(
      `${getApiBaseUrl()}/api/v1/jobs?page=1&page_size=100`,
      { next: { revalidate: 300 } }
    );
    if (!res.ok) return staticRoutes;
    const data = (await res.json()) as PaginatedResponse<JobSummary>;

    const seenCompanies = new Set<string>();
    const jobEntries: MetadataRoute.Sitemap = [];
    const companyEntries: MetadataRoute.Sitemap = [];

    for (const job of data.items) {
      jobEntries.push({
        url: `${siteUrl}/jobs/${job.slug}`,
        lastModified: job.published_at ? new Date(job.published_at) : new Date(),
        changeFrequency: "daily",
        priority: 0.8,
      });
      if (!seenCompanies.has(job.company.slug)) {
        seenCompanies.add(job.company.slug);
        companyEntries.push({
          url: `${siteUrl}/companies/${job.company.slug}`,
          changeFrequency: "weekly",
          priority: 0.7,
        });
      }
    }

    return [...staticRoutes, ...jobEntries, ...companyEntries];
  } catch {
    return staticRoutes;
  }
}
