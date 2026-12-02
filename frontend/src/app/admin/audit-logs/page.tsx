"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { AdminAuditLogsView } from "@/features/admin-tabs/components/admin-audit-logs-view";

export default function AdminAuditLogsPage() {
  return (
    <RequireAuth requireAdmin requirePermission="audit:read">
      <AdminAuditLogsView />
    </RequireAuth>
  );
}
