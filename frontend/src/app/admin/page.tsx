"use client";

import Link from "next/link";
import { ScrollTextIcon, UsersIcon } from "lucide-react";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

function AdminHomeContent() {
  const { user, isSuperAdmin, hasPermission } = useAuth();
  if (!user) return null;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Admin Console
          </h1>
          <p className="text-sm text-muted-foreground">
            Internal management workspace for {user.full_name}
          </p>
        </div>
        <Badge variant="secondary">{user.role}</Badge>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {isSuperAdmin && (
          <Card>
            <CardHeader>
              <UsersIcon className="size-5 text-muted-foreground" />
              <CardTitle>Staff &amp; RBAC</CardTitle>
              <CardDescription>
                Create internal ADMIN staff accounts and assign granular
                permissions.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="sm">
                <Link href="/admin/staff">Manage Staff</Link>
              </Button>
            </CardContent>
          </Card>
        )}

        {hasPermission("audit:read") && (
          <Card>
            <CardHeader>
              <ScrollTextIcon className="size-5 text-muted-foreground" />
              <CardTitle>Audit Logs</CardTitle>
              <CardDescription>
                Inspect immutable security, RBAC, and administrative event logs.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="sm" variant="outline">
                <Link href="/admin/audit-logs">View Audit Logs</Link>
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

export default function AdminPage() {
  return (
    <RequireAuth requireAdmin>
      <AdminHomeContent />
    </RequireAuth>
  );
}
