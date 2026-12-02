"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { CandidateSavedJobsView } from "@/features/candidate-tabs/components/candidate-saved-jobs-view";

export default function SavedJobsPage() {
  return (
    <RequireAuth>
      <CandidateSavedJobsView />
    </RequireAuth>
  );
}
