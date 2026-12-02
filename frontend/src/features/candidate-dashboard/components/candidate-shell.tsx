"use client";

import type { ReactNode } from "react";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { PageHeader } from "@/components/ui/page-header";

interface CandidateShellProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function CandidateShell({
  title,
  description,
  actions,
  children,
}: CandidateShellProps) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader title={title} description={description} actions={actions} />
      <DashboardNav />
      {children}
    </div>
  );
}
