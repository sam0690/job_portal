import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CourseDetailClient } from "@/components/courses/course-detail-client";
import { getApiBaseUrl } from "@/lib/env";
import type { CourseDetail } from "@/types/portal";

export const revalidate = 60;

async function getCourse(slug: string): Promise<CourseDetail | null> {
  try {
    const res = await fetch(
      `${getApiBaseUrl()}/api/v1/courses/${encodeURIComponent(slug)}`,
      { next: { revalidate: 60 } }
    );
    if (!res.ok) return null;
    return (await res.json()) as CourseDetail;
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
  const course = await getCourse(slug);
  if (!course) {
    return { title: "Course Not Found | TechSphere Portal" };
  }
  return {
    title: `${course.title} | TechSphere Courses`,
    description:
      course.subtitle ?? `Learn ${course.title} with ${course.instructor_name}.`,
  };
}

export default async function CourseDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const course = await getCourse(slug);
  if (!course) {
    notFound();
  }

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Course",
    name: course.title,
    description: course.subtitle ?? course.title,
    provider: {
      "@type": "Organization",
      name: "TechSphere Portal",
    },
    instructor: {
      "@type": "Person",
      name: course.instructor_name,
    },
    isAccessibleForFree: course.is_free,
    offers: {
      "@type": "Offer",
      price: course.is_free ? "0" : String(course.price_npr),
      priceCurrency: course.currency || "NPR",
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <CourseDetailClient course={course} />
    </>
  );
}
