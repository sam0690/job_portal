"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { CandidateDashboardView } from "@/features/candidate-dashboard/components/candidate-dashboard-view";

export default function DashboardPage() {
  return (
    <RequireAuth>
      <CandidateDashboardView />
    </RequireAuth>
  );
}
