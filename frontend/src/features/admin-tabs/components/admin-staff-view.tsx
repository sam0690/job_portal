"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { PlusIcon, ShieldIcon, UsersIcon } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdminShell } from "@/features/admin-dashboard/components/admin-shell";
import { TriageFilterBar } from "@/features/shared/components/triage-filter-bar";
import { WidgetBoundary } from "@/features/shared/components/widget-boundary";
import { formatRelativeTime } from "@/features/shared/lib/status-semantics";
import { ApiError } from "@/lib/api-client";
import { authFetch } from "@/lib/auth-client";
import type { AdminStaff, Page } from "@/types/auth";

function StaffContent() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<AdminStaff | null>(null);

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);

  const permissionsQuery = useSuspenseQuery({
    queryKey: ["admin", "staff", "permissions"],
    queryFn: () => authFetch<string[]>("/api/v1/admin/staff/permissions"),
  });

  const staffQuery = useSuspenseQuery({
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
    onSuccess: () => {
      toast.success("Admin staff member created");
      setEmail("");
      setFullName("");
      setPassword("");
      setSelectedPerms([]);
      setCreateOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["admin", "staff", "list"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to create staff"
      );
    },
  });

  const updatePermsMutation = useMutation({
    mutationFn: (vars: { userId: string; permissions: string[] }) =>
      authFetch<AdminStaff>(`/api/v1/admin/staff/${vars.userId}/permissions`, {
        method: "PUT",
        body: { permissions: vars.permissions },
      }),
    onSuccess: (updated) => {
      setEditingStaff(updated);
      void queryClient.invalidateQueries({ queryKey: ["admin", "staff", "list"] });
      toast.success("Permissions updated");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to update permissions"
      );
    },
  });

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return staffQuery.data.items;
    return staffQuery.data.items.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
    );
  }, [staffQuery.data.items, search]);

  const columns = useMemo<ColumnDef<AdminStaff>[]>(
    () => [
      {
        accessorKey: "full_name",
        header: "Staff Member",
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-foreground">
              {row.original.full_name}
            </p>
            <p className="text-xs text-muted-foreground">{row.original.email}</p>
          </div>
        ),
      },
      {
        accessorKey: "role",
        header: "Role",
        cell: ({ row }) => (
          <Badge variant="secondary">{row.original.role}</Badge>
        ),
      },
      {
        accessorKey: "permissions",
        header: "Granular Permissions",
        cell: ({ row }) =>
          row.original.role === "SUPER_ADMIN" ? (
            <StatusBadge label="All Permissions" tone="success" />
          ) : (
            <div className="flex flex-wrap gap-1">
              {row.original.permissions.length === 0 ? (
                <span className="text-xs text-muted-foreground">None</span>
              ) : (
                row.original.permissions.map((perm) => (
                  <Badge key={perm} variant="outline" className="text-[11px]">
                    {perm}
                  </Badge>
                ))
              )}
            </div>
          ),
      },
      {
        accessorKey: "last_login_at",
        header: "Last Login",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.last_login_at
              ? formatRelativeTime(row.original.last_login_at)
              : "Never"}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) =>
          row.original.role !== "SUPER_ADMIN" ? (
            <div className="flex justify-end">
              <Button
                variant="outline"
                size="xs"
                onClick={() => setEditingStaff(row.original)}
              >
                <ShieldIcon className="size-3" />
                Permissions
              </Button>
            </div>
          ) : null,
      },
    ],
    []
  );

  const table = useReactTable({
    data: filteredStaff,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    createStaffMutation.mutate();
  }

  return (
    <div className="space-y-4">
      <TriageFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search staff name or email..."
        rightSlot={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <PlusIcon className="size-3.5" />
            Add Staff Member
          </Button>
        }
      />

      <Card className="border-border bg-card">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id}>
                  {hg.headers.map((h) => (
                    <TableHead key={h.id}>
                      {h.isPlaceholder
                        ? null
                        : flexRender(
                            h.column.columnDef.header,
                            h.getContext()
                          )}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={columns.length}
                    className="py-8 text-center text-sm text-muted-foreground"
                  >
                    <UsersIcon className="mx-auto mb-2 size-5 opacity-50" />
                    No staff accounts match your search.
                  </TableCell>
                </TableRow>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Create Staff Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create Internal Admin</DialogTitle>
            <DialogDescription>
              Provision a new ADMIN account with granular permissions.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Full Name *</Label>
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Email *</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Initial Password *</Label>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Permissions</Label>
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-border p-3">
                {permissionsQuery.data.map((perm) => {
                  const checked = selectedPerms.includes(perm);
                  return (
                    <label
                      key={perm}
                      className="flex cursor-pointer items-center gap-2 text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedPerms((prev) =>
                            checked
                              ? prev.filter((p) => p !== perm)
                              : [...prev, perm]
                          )
                        }
                      />
                      <span>{perm}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={createStaffMutation.isPending}
              >
                Create Staff
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Permission Matrix Editor Sheet */}
      <Sheet
        open={Boolean(editingStaff)}
        onOpenChange={(open) => {
          if (!open) setEditingStaff(null);
        }}
      >
        <SheetContent side="right" className="sm:max-w-md">
          <SheetHeader className="border-b border-border">
            <SheetTitle>{editingStaff?.full_name}</SheetTitle>
            <SheetDescription>{editingStaff?.email}</SheetDescription>
          </SheetHeader>
          {editingStaff ? (
            <div className="space-y-3 p-6">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Permission Matrix
              </p>
              <div className="space-y-2">
                {permissionsQuery.data.map((perm) => {
                  const granted = editingStaff.permissions.includes(perm);
                  return (
                    <label
                      key={perm}
                      className="flex cursor-pointer items-center justify-between rounded-lg border border-border p-3 text-sm"
                    >
                      <span className="font-mono text-xs">{perm}</span>
                      <input
                        type="checkbox"
                        checked={granted}
                        disabled={updatePermsMutation.isPending}
                        onChange={() => {
                          const nextPerms = granted
                            ? editingStaff.permissions.filter((p) => p !== perm)
                            : [...editingStaff.permissions, perm];
                          updatePermsMutation.mutate({
                            userId: editingStaff.id,
                            permissions: nextPerms,
                          });
                        }}
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

export function AdminStaffView() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;

  return (
    <AdminShell
      title="Staff & RBAC"
      description="Create internal ADMIN accounts and manage granular permissions."
    >
      <WidgetBoundary
        fallback={<Skeleton className="h-80 w-full rounded-xl" />}
        errorTitle="Unable to load staff directory"
      >
        <StaffContent />
      </WidgetBoundary>
    </AdminShell>
  );
}
