import type { Metadata } from "next";
import Link from "next/link";
import { MailIcon, MapPinIcon } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = {
  title: "Contact",
  description: "Contact TechSphere support and operations.",
};

export default function ContactPage() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-12 sm:px-6">
      <PageHeader
        title="Contact TechSphere"
        description="Questions about job listings, course enrollments, or your account data? Reach out to our team."
      />

      <div className="grid gap-6 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <MailIcon className="size-5 text-primary" aria-hidden="true" />
            <CardTitle>Support &amp; Operations</CardTitle>
            <CardDescription>
              For candidate support, employer partnerships, or privacy inquiries.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm">
            <a
              href="mailto:support@techsphere.dev"
              className="font-medium text-primary hover:underline"
            >
              support@techsphere.dev
            </a>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <MapPinIcon className="size-5 text-primary" aria-hidden="true" />
            <CardTitle>Office</CardTitle>
            <CardDescription>
              Operations &amp; curriculum team
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Kathmandu, Nepal
          </CardContent>
        </Card>
      </div>

      <p className="text-xs text-muted-foreground">
        Looking to manage your consent preferences or delete your account? Visit{" "}
        <Link href="/dashboard/privacy" className="text-primary hover:underline">
          Privacy &amp; Data
        </Link>{" "}
        in your candidate dashboard.
      </p>
    </div>
  );
}
