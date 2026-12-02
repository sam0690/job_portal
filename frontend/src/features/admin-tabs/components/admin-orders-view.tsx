"use client";

import { useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { CheckIcon, ReceiptIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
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
import {
  formatRelativeTime,
  getOrderStatusMeta,
} from "@/features/shared/lib/status-semantics";
import {
  fetchAdminOrders,
  refundAdminOrder,
  rejectAdminManualOrder,
  verifyAdminManualOrder,
} from "@/lib/admin-client";
import { ApiError } from "@/lib/api-client";
import type { OrderItem } from "@/types/portal";

const STATUS_PILLS = [
  { label: "All", value: "" },
  { label: "Pending Verification", value: "PENDING" },
  { label: "Paid", value: "PAID" },
  { label: "Failed", value: "FAILED" },
  { label: "Refunded", value: "REFUNDED" },
];

function OrdersContent() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("orders:manage");
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState("");
  const [providerFilter, setProviderFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<OrderItem | null>(null);
  const [refundReason, setRefundReason] = useState("");

  const ordersQuery = useSuspenseQuery({
    queryKey: ["admin-orders", 1, statusFilter, providerFilter, search],
    queryFn: () =>
      fetchAdminOrders({
        page: 1,
        status: statusFilter || undefined,
        provider: providerFilter || undefined,
        q: search.trim() || undefined,
      }),
  });

  const verifyMutation = useMutation({
    mutationFn: (orderId: string) => verifyAdminManualOrder(orderId),
    onSuccess: (updated) => {
      toast.success("Manual bank transfer approved and enrollment unlocked.");
      setSelectedOrder(updated);
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      void queryClient.invalidateQueries({
        queryKey: ["admin-analytics-summary"],
      });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Approval failed.");
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (orderId: string) => rejectAdminManualOrder(orderId),
    onSuccess: (updated) => {
      toast.success("Manual order rejected.");
      setSelectedOrder(updated);
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Rejection failed.");
    },
  });

  const refundMutation = useMutation({
    mutationFn: ({ orderId, reason }: { orderId: string; reason: string }) =>
      refundAdminOrder(orderId, reason),
    onSuccess: (updated) => {
      toast.success("Order refunded and enrollment revoked.");
      setSelectedOrder(updated);
      setRefundReason("");
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Refund failed.");
    },
  });

  const columns = useMemo<ColumnDef<OrderItem>[]>(
    () => [
      {
        accessorKey: "order_number",
        header: "Order Ref",
        cell: ({ row }) => (
          <div>
            <p className="font-mono text-xs font-medium text-foreground">
              {row.original.order_number}
            </p>
            {row.original.manual_reference ? (
              <p className="font-mono text-[11px] text-muted-foreground">
                Bank: {row.original.manual_reference}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: "user_name",
        header: "Customer",
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-medium text-foreground">
              {row.original.user_name ?? "Customer"}
            </p>
            <p className="text-xs text-muted-foreground">
              {row.original.user_email ?? row.original.user_id}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "course_title",
        header: "Course & Amount",
        cell: ({ row }) => (
          <div>
            <p className="line-clamp-1 text-xs font-medium text-foreground">
              {row.original.course_title}
            </p>
            <p className="text-xs text-muted-foreground">
              NPR {Number(row.original.amount_npr).toLocaleString()}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "provider",
        header: "Gateway",
        cell: ({ row }) => (
          <StatusBadge label={row.original.provider} tone="neutral" />
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => {
          const meta = getOrderStatusMeta(row.original.status);
          return <StatusBadge label={meta.label} tone={meta.tone} />;
        },
      },
      {
        accessorKey: "created_at",
        header: "Date",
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
    data: ordersQuery.data.items,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div className="space-y-4">
      <TriageFilterBar
        pills={STATUS_PILLS}
        activeValue={statusFilter}
        onPillChange={setStatusFilter}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search order number, ref, or email..."
        rightSlot={
          <select
            aria-label="Filter by gateway"
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
            className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs"
          >
            <option value="">All Gateways</option>
            <option value="ESEWA">eSewa</option>
            <option value="KHALTI">Khalti</option>
            <option value="MANUAL_BANK">Manual Bank</option>
          </select>
        }
      />

      {ordersQuery.data.items.length === 0 ? (
        <EmptyState
          icon={ReceiptIcon}
          title="No orders match this filter"
          description="Try resetting your status or gateway filter."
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
                    onClick={() => setSelectedOrder(row.original)}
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

      {/* Slide-over Order Detail Drawer */}
      <Sheet
        open={Boolean(selectedOrder)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedOrder(null);
            setRefundReason("");
          }
        }}
      >
        <SheetContent side="right" className="flex flex-col gap-0 p-0 sm:max-w-lg">
          <SheetHeader className="border-b border-border px-6 py-4">
            <SheetTitle>
              Order {selectedOrder?.order_number}
            </SheetTitle>
            <SheetDescription>
              {selectedOrder?.course_title} ·{" "}
              {selectedOrder?.user_email ?? selectedOrder?.user_id}
            </SheetDescription>
          </SheetHeader>

          {selectedOrder ? (
            <div className="flex-1 space-y-5 overflow-y-auto p-6 text-sm">
              <div className="space-y-2 rounded-lg border border-border bg-surface/40 p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Status</span>
                  <StatusBadge
                    label={getOrderStatusMeta(selectedOrder.status).label}
                    tone={getOrderStatusMeta(selectedOrder.status).tone}
                  />
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Gateway</span>
                  <span className="font-medium">{selectedOrder.provider}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Amount</span>
                  <span className="font-medium">
                    NPR {Number(selectedOrder.amount_npr).toLocaleString()}
                  </span>
                </div>
                {selectedOrder.manual_reference ? (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Bank Ref</span>
                    <span className="font-mono font-medium">
                      {selectedOrder.manual_reference}
                    </span>
                  </div>
                ) : null}
                {selectedOrder.manual_note ? (
                  <div className="border-t border-border pt-2">
                    <span className="text-muted-foreground">Note: </span>
                    <span>{selectedOrder.manual_note}</span>
                  </div>
                ) : null}
              </div>

              {selectedOrder.transactions &&
              selectedOrder.transactions.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Transaction Logs
                  </p>
                  <div className="space-y-2">
                    {selectedOrder.transactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="rounded-lg border border-border p-3 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-medium">
                            {tx.event_type} ({tx.provider})
                          </span>
                          <StatusBadge
                            label={tx.status}
                            tone={
                              tx.status === "SUCCEEDED"
                                ? "success"
                                : tx.status === "PENDING"
                                  ? "warning"
                                  : "danger"
                            }
                          />
                        </div>
                        {tx.provider_ref ? (
                          <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                            Ref: {tx.provider_ref}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {canManage && selectedOrder.status === "PAID" ? (
                <div className="space-y-2 rounded-lg border border-border p-4">
                  <Label htmlFor="admin-refund-reason">Refund Reason</Label>
                  <Input
                    id="admin-refund-reason"
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    placeholder="Reason for refund & enrollment revocation..."
                  />
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={!refundReason.trim() || refundMutation.isPending}
                    onClick={() =>
                      refundMutation.mutate({
                        orderId: selectedOrder.id,
                        reason: refundReason.trim(),
                      })
                    }
                  >
                    <RotateCcwIcon className="size-3.5" />
                    Issue Refund
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          {canManage &&
          selectedOrder?.provider === "MANUAL_BANK" &&
          selectedOrder.status === "PENDING" ? (
            <SheetFooter className="flex-row justify-end gap-2 border-t border-border px-6 py-4">
              <Button
                variant="destructive"
                size="sm"
                disabled={rejectMutation.isPending}
                onClick={() => rejectMutation.mutate(selectedOrder.id)}
              >
                <XIcon className="size-3.5" />
                Reject
              </Button>
              <Button
                size="sm"
                disabled={verifyMutation.isPending}
                onClick={() => verifyMutation.mutate(selectedOrder.id)}
              >
                <CheckIcon className="size-3.5" />
                Verify &amp; Enroll
              </Button>
            </SheetFooter>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

export function AdminOrdersView() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;

  return (
    <AdminShell
      title="Orders & Payments"
      description="Verify manual bank transfers, inspect gateway transactions, and manage refunds."
    >
      <WidgetBoundary
        fallback={<Skeleton className="h-80 w-full rounded-xl" />}
        errorTitle="Unable to load orders"
      >
        <OrdersContent />
      </WidgetBoundary>
    </AdminShell>
  );
}
