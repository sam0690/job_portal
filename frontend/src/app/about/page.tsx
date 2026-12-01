import type { Metadata } from "next";
import Link from "next/link";
import { HealthStatus } from "@/components/health-status";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = {
  title: "About",
  description:
    "Learn how TechSphere curates verified job opportunities and practical technical courses.",
};

export default function AboutPage() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-12 sm:px-6">
      <PageHeader
        eyebrow="Platform"
        title="About TechSphere"
        description="An admin-managed job portal and technical learning platform built for transparency and candidate privacy."
      />

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Verified Opportunities</CardTitle>
            <CardDescription>
              Every employer profile and job listing is reviewed and published
              by internal TechSphere operations staff.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-muted-foreground">
            Candidates never have to worry about duplicate spam postings or
            unverified recruiters scraping their resumes.
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Privacy-First CV Control</CardTitle>
            <CardDescription>
              Your PDF resumes are stored in private object storage with zero
              public URLs.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-muted-foreground">
            Downloads use short-lived presigned links, and talent-pool outreach
            is strictly gated by your explicit consent settings.
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Platform Status</CardTitle>
          <CardDescription>
            Real-time API, database, and cache readiness.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <HealthStatus />
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href="/jobs">Browse Open Roles</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href="/contact">Contact Support</Link>
        </Button>
      </div>
    </div>
  );
}
