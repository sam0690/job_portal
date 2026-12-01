"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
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
import { authFetch } from "@/lib/auth-client";
import type { AuditLogEntry, Page } from "@/types/auth";

function AuditLogsContent() {
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState("");

  const query = useQuery({
    queryKey: ["admin", "audit-logs", page, actionFilter],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        page_size: "20",
      });
      if (actionFilter.trim()) {
        params.set("action", actionFilter.trim());
      }
      return authFetch<Page<AuditLogEntry>>(
        `/api/v1/admin/audit-logs?${params.toString()}`
      );
    },
  });

  const meta = query.data?.meta;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Audit Logs</h1>
          <p className="text-sm text-muted-foreground">
            Append-only log of authentication, RBAC, and administrative actions.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin">Back to Admin</Link>
        </Button>
      </div>

      <AdminNav />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Event Stream</CardTitle>
              <CardDescription>
                {meta ? `${meta.total_items} recorded events` : "Loading..."}
              </CardDescription>
            </div>
            <Input
              className="w-full sm:w-64"
              placeholder="Filter by exact action..."
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {query.isLoading && (
            <p className="text-sm text-muted-foreground">Loading audit logs...</p>
          )}
          {query.data?.items.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No audit log entries match your filter.
            </p>
          )}
          {query.data?.items.map((entry) => (
            <div
              key={entry.id}
              className="flex flex-col gap-1 rounded-lg border p-3 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant="secondary">{entry.action}</Badge>
                  <span className="font-mono text-xs text-muted-foreground">
                    {entry.resource_type}
                    {entry.resource_id ? `:${entry.resource_id}` : ""}
                  </span>
                </div>
                <span className="text-xs text-muted-foreground">
                  {new Date(entry.created_at).toLocaleString()}
                </span>
              </div>
              <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                <span>Actor: {entry.actor_id ?? "system"}</span>
                <span>IP: {entry.ip_address ?? "n/a"}</span>
              </div>
            </div>
          ))}

          {meta && meta.total_pages > 1 && (
            <div className="mt-2 flex items-center justify-between">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-xs text-muted-foreground">
                Page {meta.page} of {meta.total_pages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= meta.total_pages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function AdminAuditLogsPage() {
  return (
    <RequireAuth requireAdmin requirePermission="audit:read">
      <AuditLogsContent />
    </RequireAuth>
  );
}
