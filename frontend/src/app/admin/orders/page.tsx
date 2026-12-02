"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { AdminOrdersView } from "@/features/admin-tabs/components/admin-orders-view";

export default function AdminOrdersPage() {
  return (
    <RequireAuth requireAdmin requirePermission="orders:manage">
      <AdminOrdersView />
    </RequireAuth>
  );
}
