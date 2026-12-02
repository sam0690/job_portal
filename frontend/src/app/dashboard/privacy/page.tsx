"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { CandidatePrivacyView } from "@/features/candidate-tabs/components/candidate-privacy-view";

export default function PrivacyPage() {
  return (
    <RequireAuth>
      <CandidatePrivacyView />
    </RequireAuth>
  );
}
