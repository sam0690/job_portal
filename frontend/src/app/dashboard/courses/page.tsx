"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { CandidateCoursesView } from "@/features/candidate-tabs/components/candidate-courses-view";

export default function MyCoursesPage() {
  return (
    <RequireAuth>
      <CandidateCoursesView />
    </RequireAuth>
  );
}
