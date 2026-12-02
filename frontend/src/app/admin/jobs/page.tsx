"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { AdminJobsView } from "@/features/admin-tabs/components/admin-jobs-view";

export default function AdminJobsPage() {
  return (
    <RequireAuth requireAdmin requirePermission="jobs:write">
      <AdminJobsView />
    </RequireAuth>
  );
}
