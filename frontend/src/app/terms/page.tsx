import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "Terms of service for using TechSphere Portal.",
};

export default function TermsPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-12 sm:px-6">
      <PageHeader
        title="Terms of Service"
        description="Effective version: 2026-01"
      />
      <div className="flex flex-col gap-4 text-sm leading-relaxed text-muted-foreground">
        <p>
          By creating an account or using TechSphere Portal, you agree to
          provide accurate profile information and use the platform solely for
          legitimate career and educational purposes.
        </p>
        <h2 className="text-base font-semibold text-foreground">
          1. Candidate Accounts
        </h2>
        <p>
          You are responsible for maintaining the confidentiality of your
          credentials and ensuring uploaded CV documents are valid PDFs owned
          by you.
        </p>
        <h2 className="text-base font-semibold text-foreground">
          2. Course Materials
        </h2>
        <p>
          Course lessons and downloadable resources are licensed for personal
          educational use only and may not be redistributed without written
          permission.
        </p>
      </div>
    </div>
  );
}
