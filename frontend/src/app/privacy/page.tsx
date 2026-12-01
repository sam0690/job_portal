import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How TechSphere collects, stores, and protects candidate and student data.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-12 sm:px-6">
      <PageHeader
        title="Privacy Policy"
        description="Effective version: 2026-01"
      />
      <div className="flex flex-col gap-4 text-sm leading-relaxed text-muted-foreground">
        <p>
          TechSphere Portal collects only the information necessary to manage
          your account, candidate profile, private PDF CVs, job applications,
          and course enrollments.
        </p>
        <h2 className="text-base font-semibold text-foreground">
          1. Private CV Storage
        </h2>
        <p>
          Uploaded PDF CVs are stored in private Backblaze B2 object storage
          without public URLs. Access is restricted to you and authorized
          internal administrators reviewing your applications, with all admin
          downloads recorded in an immutable audit log.
        </p>
        <h2 className="text-base font-semibold text-foreground">
          2. Recruitment Outreach Consent
        </h2>
        <p>
          Submitting a job application only shares your materials for that
          specific vacancy. Inclusion in proactive talent-pool outreach requires
          your explicit opt-in under Privacy &amp; Data in your dashboard.
        </p>
        <h2 className="text-base font-semibold text-foreground">
          3. Account Deletion
        </h2>
        <p>
          You can permanently delete and anonymize your account at any time from
          your dashboard. Your profile is deleted, CVs are removed from object
          storage, and active sessions are revoked immediately.
        </p>
      </div>
    </div>
  );
}
