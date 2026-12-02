"use client";

import { useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ScrollTextIcon } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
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
import { authFetch } from "@/lib/auth-client";
import type { AuditLogEntry, Page } from "@/types/auth";

function AuditLogsContent() {
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState("");
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);

  const query = useSuspenseQuery({
    queryKey: ["admin", "audit-logs", page, actionFilter],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        page_size: "25",
      });
      if (actionFilter.trim()) {
        params.set("action", actionFilter.trim());
      }
      return authFetch<Page<AuditLogEntry>>(
        `/api/v1/admin/audit-logs?${params.toString()}`
      );
    },
  });

  const meta = query.data.meta;

  const columns = useMemo<ColumnDef<AuditLogEntry>[]>(
    () => [
      {
        accessorKey: "action",
        header: "Action",
        cell: ({ row }) => (
          <Badge variant="outline" className="font-mono text-[11px]">
            {row.original.action}
          </Badge>
        ),
      },
      {
        accessorKey: "resource_type",
        header: "Target Resource",
        cell: ({ row }) => (
          <div className="text-xs">
            <p className="font-medium text-foreground">
              {row.original.resource_type}
            </p>
            {row.original.resource_id ? (
              <p className="font-mono text-[11px] text-muted-foreground">
                {row.original.resource_id}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: "ip_address",
        header: "IP Address",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground">
            {row.original.ip_address ?? "—"}
          </span>
        ),
      },
      {
        accessorKey: "created_at",
        header: "Timestamp",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {formatRelativeTime(row.original.created_at)}
          </span>
        ),
      },
    ],
    []
  );

  const table = useReactTable({
    data: query.data.items,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="space-y-4">
      <TriageFilterBar
        searchValue={actionFilter}
        onSearchChange={(val) => {
          setActionFilter(val);
          setPage(1);
        }}
        searchPlaceholder="Filter by action (e.g. CV_DOWNLOAD, ORDER_VERIFIED)..."
        rightSlot={
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>
              Page {meta.page} of {Math.max(1, meta.total_pages)}
            </span>
            <Button
              variant="outline"
              size="xs"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Prev
            </Button>
            <Button
              variant="outline"
              size="xs"
              disabled={page >= meta.total_pages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        }
      />

      {query.data.items.length === 0 ? (
        <EmptyState
          icon={ScrollTextIcon}
          title="No audit events found"
          description="No security or administrative events match your filter."
        />
      ) : (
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
                {table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    onClick={() => setSelectedLog(row.original)}
                    className="cursor-pointer"
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Slide-over JSON Metadata Viewer */}
      <Sheet
        open={Boolean(selectedLog)}
        onOpenChange={(open) => {
          if (!open) setSelectedLog(null);
        }}
      >
        <SheetContent side="right" className="sm:max-w-lg">
          <SheetHeader className="border-b border-border">
            <SheetTitle>{selectedLog?.action}</SheetTitle>
            <SheetDescription>
              {selectedLog
                ? `${selectedLog.resource_type} · ${new Date(selectedLog.created_at).toLocaleString()}`
                : ""}
            </SheetDescription>
          </SheetHeader>
          {selectedLog ? (
            <div className="space-y-4 p-6 text-xs">
              <div className="space-y-1.5 rounded-lg border border-border bg-surface/40 p-3">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Actor ID</span>
                  <span className="font-mono">
                    {selectedLog.actor_id ?? "System"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Resource ID</span>
                  <span className="font-mono">
                    {selectedLog.resource_id ?? "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">IP Address</span>
                  <span className="font-mono">
                    {selectedLog.ip_address ?? "—"}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="font-medium tracking-wide text-muted-foreground uppercase">
                  Event Metadata (JSON)
                </p>
                <pre className="max-h-[50vh] overflow-auto rounded-lg border border-border bg-muted p-3 font-mono text-[11px] leading-relaxed">
                  {JSON.stringify(selectedLog.metadata, null, 2)}
                </pre>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

export function AdminAuditLogsView() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;

  return (
    <AdminShell
      title="Audit Logs"
      description="Append-only log of authentication, RBAC, CV access, and administrative actions."
    >
      <WidgetBoundary
        fallback={<Skeleton className="h-80 w-full rounded-xl" />}
        errorTitle="Unable to load audit logs"
      >
        <AuditLogsContent />
      </WidgetBoundary>
    </AdminShell>
  );
}
