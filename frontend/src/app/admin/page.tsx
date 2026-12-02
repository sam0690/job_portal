"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { AdminDashboardView } from "@/features/admin-dashboard/components/admin-dashboard-view";

export default function AdminPage() {
  return (
    <RequireAuth requireAdmin>
      <AdminDashboardView />
    </RequireAuth>
  );
}
