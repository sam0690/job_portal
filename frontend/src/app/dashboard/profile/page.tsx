"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { CandidateProfileView } from "@/features/candidate-tabs/components/candidate-profile-view";

export default function ProfilePage() {
  return (
    <RequireAuth>
      <CandidateProfileView />
    </RequireAuth>
  );
}
