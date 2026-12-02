"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { AdminCandidatesView } from "@/features/admin-tabs/components/admin-candidates-view";

export default function AdminCandidatesPage() {
  return (
    <RequireAuth requireAdmin requirePermission="applications:read">
      <AdminCandidatesView />
    </RequireAuth>
  );
}
