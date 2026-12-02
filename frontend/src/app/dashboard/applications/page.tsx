"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { CandidateApplicationsView } from "@/features/candidate-tabs/components/candidate-applications-view";

export default function MyApplicationsPage() {
  return (
    <RequireAuth>
      <CandidateApplicationsView />
    </RequireAuth>
  );
}
