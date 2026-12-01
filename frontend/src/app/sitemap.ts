import type { MetadataRoute } from "next";
import { getApiBaseUrl } from "@/lib/env";
import type { CourseSummary, JobSummary, PaginatedResponse } from "@/types/portal";

export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${siteUrl}/`, changeFrequency: "daily", priority: 1.0 },
    { url: `${siteUrl}/jobs`, changeFrequency: "hourly", priority: 0.9 },
    { url: `${siteUrl}/courses`, changeFrequency: "daily", priority: 0.8 },
    { url: `${siteUrl}/about`, changeFrequency: "monthly", priority: 0.5 },
  ];

  const jobEntries: MetadataRoute.Sitemap = [];
  const companyEntries: MetadataRoute.Sitemap = [];
  const courseEntries: MetadataRoute.Sitemap = [];

  try {
    const [jobsRes, coursesRes] = await Promise.all([
      fetch(`${getApiBaseUrl()}/api/v1/jobs?page=1&page_size=100`, {
        next: { revalidate: 300 },
      }),
      fetch(`${getApiBaseUrl()}/api/v1/courses?page=1&page_size=100`, {
        next: { revalidate: 300 },
      }),
    ]);

    if (jobsRes.ok) {
      const data = (await jobsRes.json()) as PaginatedResponse<JobSummary>;
      const seenCompanies = new Set<string>();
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
    }

    if (coursesRes.ok) {
      const courseData = (await coursesRes.json()) as PaginatedResponse<CourseSummary>;
      for (const course of courseData.items) {
        courseEntries.push({
          url: `${siteUrl}/courses/${course.slug}`,
          lastModified: course.published_at ? new Date(course.published_at) : new Date(),
          changeFrequency: "weekly",
          priority: 0.8,
        });
      }
    }
  } catch {
    // Return static routes if backend is unreachable during build
  }

  return [...staticRoutes, ...jobEntries, ...companyEntries, ...courseEntries];
}
