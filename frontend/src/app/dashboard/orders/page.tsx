"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { CandidateOrdersView } from "@/features/candidate-tabs/components/candidate-orders-view";

export default function MyOrdersPage() {
  return (
    <RequireAuth>
      <CandidateOrdersView />
    </RequireAuth>
  );
}
