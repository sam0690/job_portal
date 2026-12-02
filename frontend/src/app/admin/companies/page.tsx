"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { AdminCompaniesView } from "@/features/admin-tabs/components/admin-companies-view";

export default function AdminCompaniesPage() {
  return (
    <RequireAuth requireAdmin requirePermission="jobs:write">
      <AdminCompaniesView />
    </RequireAuth>
  );
}
