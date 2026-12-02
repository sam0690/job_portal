"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { AdminApplicationsView } from "@/features/admin-tabs/components/admin-applications-view";

export default function AdminApplicationsPage() {
  return (
    <RequireAuth requireAdmin requirePermission="applications:read">
      <AdminApplicationsView />
    </RequireAuth>
  );
}
