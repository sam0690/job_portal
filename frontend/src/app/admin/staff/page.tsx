"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AdminNav } from "@/components/admin/admin-nav";
import { RequireAuth } from "@/components/auth/require-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api-client";
import { authFetch } from "@/lib/auth-client";
import type { AdminStaff, Page } from "@/types/auth";

function StaffManagementContent() {
  const queryClient = useQueryClient();

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);

  const permissionsQuery = useQuery({
    queryKey: ["admin", "staff", "permissions"],
    queryFn: () => authFetch<string[]>("/api/v1/admin/staff/permissions"),
  });

  const staffQuery = useQuery({
    queryKey: ["admin", "staff", "list"],
    queryFn: () =>
      authFetch<Page<AdminStaff>>("/api/v1/admin/staff?page=1&page_size=50"),
  });

  const createStaffMutation = useMutation({
    mutationFn: () =>
      authFetch<AdminStaff>("/api/v1/admin/staff", {
        method: "POST",
        body: {
          email: email.trim(),
          full_name: fullName.trim(),
          password,
          permissions: selectedPerms,
        },
      }),
    onSuccess: (created) => {
      toast.success(`Created staff account for ${created.email}`);
      setEmail("");
      setFullName("");
      setPassword("");
      setSelectedPerms([]);
      void queryClient.invalidateQueries({ queryKey: ["admin", "staff"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Failed to create staff");
    },
  });

  const updatePermsMutation = useMutation({
    mutationFn: (vars: { userId: string; permissions: string[] }) =>
      authFetch<AdminStaff>(`/api/v1/admin/staff/${vars.userId}/permissions`, {
        method: "PUT",
        body: { permissions: vars.permissions },
      }),
    onSuccess: () => {
      toast.success("Permissions updated");
      void queryClient.invalidateQueries({ queryKey: ["admin", "staff"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Failed to update permissions");
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: (vars: { userId: string; isActive: boolean }) =>
      authFetch<AdminStaff>(`/api/v1/admin/staff/${vars.userId}/status`, {
        method: "PATCH",
        body: { is_active: vars.isActive },
      }),
    onSuccess: (updated) => {
      toast.success(
        `${updated.email} is now ${updated.is_active ? "active" : "inactive"}`
      );
      void queryClient.invalidateQueries({ queryKey: ["admin", "staff"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Failed to update status");
    },
  });

  function toggleNewPerm(perm: string) {
    setSelectedPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  }

  function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createStaffMutation.mutate();
  }

  const allPermissions = permissionsQuery.data ?? [];

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Staff &amp; RBAC Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Create internal ADMIN accounts and manage granular permissions.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin">Back to Admin</Link>
        </Button>
      </div>

      <AdminNav />

      <Card>
        <CardHeader>
          <CardTitle>Create ADMIN Staff Member</CardTitle>
          <CardDescription>
            New staff accounts are pre-verified and can only access granted
            permissions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="staff-name">Full name</Label>
              <Input
                id="staff-name"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Alex Reviewer"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="staff-email">Email</Label>
              <Input
                id="staff-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alex@techsphere.dev"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="staff-password">Temporary password</Label>
              <Input
                id="staff-password"
                type="password"
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 10 chars, letters & numbers"
              />
            </div>

            <div className="flex flex-col gap-2 md:col-span-3">
              <Label>Permissions</Label>
              <div className="flex flex-wrap gap-2">
                {allPermissions.map((perm) => {
                  const active = selectedPerms.includes(perm);
                  return (
                    <Button
                      key={perm}
                      type="button"
                      size="xs"
                      variant={active ? "default" : "outline"}
                      onClick={() => toggleNewPerm(perm)}
                    >
                      {perm}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="md:col-span-3">
              <Button type="submit" disabled={createStaffMutation.isPending}>
                {createStaffMutation.isPending ? "Creating..." : "Create Staff"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Internal Staff Accounts</CardTitle>
          <CardDescription>
            Click any permission pill on an ADMIN user to toggle it immediately.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {staffQuery.isLoading && (
            <p className="text-sm text-muted-foreground">Loading staff...</p>
          )}
          {staffQuery.data?.items.map((member) => (
            <div
              key={member.id}
              className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{member.full_name}</span>
                  <Badge variant="secondary">{member.role}</Badge>
                  <Badge variant={member.is_active ? "default" : "destructive"}>
                    {member.is_active ? "Active" : "Inactive"}
                  </Badge>
                </div>
                <span className="text-xs text-muted-foreground">
                  {member.email}
                </span>
                {member.role === "ADMIN" && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {allPermissions.map((perm) => {
                      const granted = member.permissions.includes(perm);
                      return (
                        <Button
                          key={perm}
                          type="button"
                          size="xs"
                          variant={granted ? "default" : "outline"}
                          disabled={updatePermsMutation.isPending}
                          onClick={() => {
                            const nextPerms = granted
                              ? member.permissions.filter((p) => p !== perm)
                              : [...member.permissions, perm];
                            updatePermsMutation.mutate({
                              userId: member.id,
                              permissions: nextPerms,
                            });
                          }}
                        >
                          {perm}
                        </Button>
                      );
                    })}
                  </div>
                )}
              </div>

              {member.role === "ADMIN" && (
                <Button
                  size="sm"
                  variant={member.is_active ? "destructive" : "outline"}
                  disabled={updateStatusMutation.isPending}
                  onClick={() =>
                    updateStatusMutation.mutate({
                      userId: member.id,
                      isActive: !member.is_active,
                    })
                  }
                >
                  {member.is_active ? "Deactivate" : "Activate"}
                </Button>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

export default function AdminStaffPage() {
  return (
    <RequireAuth requireSuperAdmin>
      <StaffManagementContent />
    </RequireAuth>
  );
}
