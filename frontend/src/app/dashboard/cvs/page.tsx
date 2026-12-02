"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { CandidateCvsView } from "@/features/candidate-tabs/components/candidate-cvs-view";

export default function CVsPage() {
  return (
    <RequireAuth>
      <CandidateCvsView />
    </RequireAuth>
  );
}
