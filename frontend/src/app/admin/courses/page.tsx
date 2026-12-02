"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { AdminCoursesView } from "@/features/admin-tabs/components/admin-courses-view";

export default function AdminCoursesPage() {
  return (
    <RequireAuth requireAdmin requirePermission="courses:write">
      <AdminCoursesView />
    </RequireAuth>
  );
}
