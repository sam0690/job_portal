"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { AdminStaffView } from "@/features/admin-tabs/components/admin-staff-view";

export default function AdminStaffPage() {
  return (
    <RequireAuth requireAdmin requireSuperAdmin>
      <AdminStaffView />
    </RequireAuth>
  );
}
