"use client";

import { useState } from "react";
import Link from "next/link";
import { ScrollTextIcon, SearchIcon, UsersIcon } from "lucide-react";
import { AdminNav } from "@/components/admin/admin-nav";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { AdminCommandPalette } from "@/features/admin-dashboard/components/admin-command-palette";
import {
  AdminPanelSkeleton,
  RecruitmentTableSkeleton,
} from "@/features/admin-dashboard/components/admin-skeletons";
import { ApplicantReviewDrawer } from "@/features/admin-dashboard/components/applicant-review-drawer";
import { ContentHealthPanel } from "@/features/admin-dashboard/components/content-health-panel";
import { FinanceTriagePanel } from "@/features/admin-dashboard/components/finance-triage-panel";
import { PendingTriageStrip } from "@/features/admin-dashboard/components/pending-triage-strip";
import { RecruitmentTriageTable } from "@/features/admin-dashboard/components/recruitment-triage-table";
import { WidgetBoundary } from "@/features/shared/components/widget-boundary";

export function AdminDashboardView() {
  const { user, isSuperAdmin, hasPermission } = useAuth();
  const [commandOpen, setCommandOpen] = useState(false);
  const [selectedApplicationId, setSelectedApplicationId] = useState<
    string | null
  >(null);

  if (!user) return null;

  const canReadApps = hasPermission("applications:read");
  const canManageOrders = hasPermission("orders:manage");
  const canWriteContent =
    hasPermission("jobs:write") || hasPermission("courses:write");
  const canReadAudit = hasPermission("audit:read");

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader
        title="Operations Command Center"
        description={`Internal workspace for ${user.full_name}`}
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCommandOpen(true)}
              className="gap-2 text-muted-foreground"
            >
              <SearchIcon className="size-3.5" />
              <span className="hidden sm:inline">Quick Jump</span>
              <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                ⌘K
              </kbd>
            </Button>
            <Badge variant="secondary">{user.role}</Badge>
          </div>
        }
      />

      <AdminNav />

      <AdminCommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        onSelectApplication={(appId) => setSelectedApplicationId(appId)}
      />

      <PendingTriageStrip />

      {canReadApps ? (
        <WidgetBoundary
          fallback={<RecruitmentTableSkeleton />}
          errorTitle="Unable to load applicant review queue"
        >
          <RecruitmentTriageTable
            onSelectApplication={(appId) => setSelectedApplicationId(appId)}
          />
        </WidgetBoundary>
      ) : null}

      {canManageOrders || canWriteContent ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {canManageOrders ? (
            <WidgetBoundary
              fallback={<AdminPanelSkeleton />}
              errorTitle="Unable to load pending payment verifications"
            >
              <FinanceTriagePanel />
            </WidgetBoundary>
          ) : null}

          {canWriteContent ? (
            <WidgetBoundary
              fallback={<AdminPanelSkeleton />}
              errorTitle="Unable to load content operations"
            >
              <ContentHealthPanel />
            </WidgetBoundary>
          ) : null}
        </div>
      ) : null}

      {isSuperAdmin || canReadAudit ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {isSuperAdmin ? (
            <Card className="border-border bg-card">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <UsersIcon className="size-4 text-primary" />
                  <CardTitle>Staff &amp; RBAC</CardTitle>
                </div>
                <CardDescription>
                  Create internal ADMIN accounts and assign granular permissions.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild size="sm">
                  <Link href="/admin/staff">Manage Staff</Link>
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {canReadAudit ? (
            <Card className="border-border bg-card">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <ScrollTextIcon className="size-4 text-primary" />
                  <CardTitle>Audit Logs</CardTitle>
                </div>
                <CardDescription>
                  Inspect immutable security, CV access, and administrative event logs.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild size="sm" variant="outline">
                  <Link href="/admin/audit-logs">View Audit Logs</Link>
                </Button>
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      <ApplicantReviewDrawer
        applicationId={selectedApplicationId}
        onOpenChange={(open) => {
          if (!open) setSelectedApplicationId(null);
        }}
      />
    </div>
  );
}
