"use client";

import { useState } from "react";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { ApplicationPipeline } from "@/features/candidate-dashboard/components/application-pipeline";
import { CandidateKpiStrip } from "@/features/candidate-dashboard/components/candidate-kpi-strip";
import {
  ApplicationPipelineSkeleton,
  ContinueLearningSkeleton,
  KpiStripSkeleton,
  NextBestActionSkeleton,
  UtilityCardSkeleton,
} from "@/features/candidate-dashboard/components/candidate-skeletons";
import { ContinueLearningSection } from "@/features/candidate-dashboard/components/continue-learning-section";
import { NextBestActionBanner } from "@/features/candidate-dashboard/components/next-best-action-banner";
import { OutreachConsentCard } from "@/features/candidate-dashboard/components/outreach-consent-card";
import { QuickCvVault } from "@/features/candidate-dashboard/components/quick-cv-vault";
import type { CandidatePipelineFilter } from "@/features/candidate-dashboard/hooks/use-candidate-dashboard";
import { WidgetBoundary } from "@/features/shared/components/widget-boundary";

export function CandidateDashboardView() {
  const { user, isAuthenticated } = useAuth();
  const [pipelineFilter, setPipelineFilter] =
    useState<CandidatePipelineFilter>("all");
  const [cvUploadOpen, setCvUploadOpen] = useState(false);

  if (!user || !isAuthenticated) return null;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader
        title="Career Hub"
        description={`Signed in as ${user.full_name} (${user.email})`}
        actions={
          <div className="flex items-center gap-2">
            <Badge variant="secondary">{user.role}</Badge>
            {user.email_verified_at ? (
              <Badge variant="default">Email Verified</Badge>
            ) : (
              <Badge variant="destructive">Email Unverified</Badge>
            )}
          </div>
        }
      />

      <DashboardNav />

      <WidgetBoundary
        fallback={<NextBestActionSkeleton />}
        errorTitle="Unable to load recommended action"
      >
        <NextBestActionBanner onOpenCvUpload={() => setCvUploadOpen(true)} />
      </WidgetBoundary>

      <WidgetBoundary
        fallback={<KpiStripSkeleton />}
        errorTitle="Unable to load summary metrics"
      >
        <CandidateKpiStrip
          activeFilter={pipelineFilter}
          onSelectFilter={setPipelineFilter}
        />
      </WidgetBoundary>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-8">
          <WidgetBoundary
            fallback={<ApplicationPipelineSkeleton />}
            errorTitle="Unable to load application pipeline"
          >
            <ApplicationPipeline
              activeFilter={pipelineFilter}
              onClearFilter={() => setPipelineFilter("all")}
              onOpenCvUpload={() => setCvUploadOpen(true)}
            />
          </WidgetBoundary>

          <WidgetBoundary
            fallback={<ContinueLearningSkeleton />}
            errorTitle="Unable to load enrolled courses"
          >
            <ContinueLearningSection />
          </WidgetBoundary>
        </div>

        <aside
          aria-label="Career utilities"
          className="flex flex-col gap-6 lg:col-span-4"
        >
          <WidgetBoundary
            fallback={<UtilityCardSkeleton />}
            errorTitle="Unable to load CV vault"
          >
            <QuickCvVault
              uploadOpen={cvUploadOpen}
              onUploadOpenChange={setCvUploadOpen}
            />
          </WidgetBoundary>

          <WidgetBoundary
            fallback={<UtilityCardSkeleton />}
            errorTitle="Unable to load outreach consent"
          >
            <OutreachConsentCard />
          </WidgetBoundary>
        </aside>
      </div>
    </div>
  );
}
