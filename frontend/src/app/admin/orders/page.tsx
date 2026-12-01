"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ReceiptIcon } from "lucide-react";
import { toast } from "sonner";
import { AdminNav } from "@/components/admin/admin-nav";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  fetchAdminOrders,
  refundAdminOrder,
  rejectAdminManualOrder,
  verifyAdminManualOrder,
} from "@/lib/admin-client";
import { ApiError } from "@/lib/api-client";

function AdminOrdersContent() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canManage = hasPermission("orders:manage");

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [providerFilter, setProviderFilter] = useState("");
  const [search, setSearch] = useState("");
  const [refundOrderId, setRefundOrderId] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState("");

  const ordersQuery = useQuery({
    queryKey: ["admin-orders", page, statusFilter, providerFilter, search],
    queryFn: () =>
      fetchAdminOrders({
        page,
        status: statusFilter || undefined,
        provider: providerFilter || undefined,
        q: search.trim() || undefined,
      }),
    enabled: canManage,
  });

  const verifyMutation = useMutation({
    mutationFn: (orderId: string) => verifyAdminManualOrder(orderId),
    onSuccess: () => {
      toast.success("Manual bank transfer approved and enrollment unlocked.");
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Approval failed.");
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (orderId: string) =>
      rejectAdminManualOrder(orderId, "Transfer could not be verified"),
    onSuccess: () => {
      toast.success("Manual bank order rejected.");
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Rejection failed.");
    },
  });

  const refundMutation = useMutation({
    mutationFn: ({ orderId, reason }: { orderId: string; reason: string }) =>
      refundAdminOrder(orderId, reason),
    onSuccess: () => {
      toast.success("Order refunded and course enrollment revoked.");
      setRefundOrderId(null);
      setRefundReason("");
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Refund failed.");
    },
  });

  if (!canManage) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
        <PageHeader title="Orders & Refunds" />
        <AdminNav />
        <ErrorBanner message="You do not have permission (orders:manage) to manage orders." />
      </div>
    );
  }

  const items = ordersQuery.data?.items ?? [];
  const meta = ordersQuery.data?.meta;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader
        title="Orders & Refunds"
        description="Verify manual bank transfers, inspect gateway transactions, and issue refunds."
      />
      <AdminNav />

      <div className="flex flex-wrap items-center gap-3">
        <Input
          placeholder="Search order #, student email, or course..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="max-w-xs"
        />
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-md border bg-background px-3 text-sm"
        >
          <option value="">All statuses</option>
          <option value="PENDING">PENDING</option>
          <option value="PAID">PAID</option>
          <option value="FAILED">FAILED</option>
          <option value="REFUNDED">REFUNDED</option>
        </select>
        <select
          aria-label="Filter by provider"
          value={providerFilter}
          onChange={(e) => {
            setProviderFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-md border bg-background px-3 text-sm"
        >
          <option value="">All providers</option>
          <option value="ESEWA">eSewa</option>
          <option value="KHALTI">Khalti</option>
          <option value="MANUAL_BANK">Manual Bank</option>
        </select>
      </div>

      {ordersQuery.isLoading ? (
        <CardListSkeleton count={4} />
      ) : ordersQuery.isError ? (
        <ErrorBanner
          message="Failed to load orders."
          onRetry={() => ordersQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={ReceiptIcon}
          title="No matching orders"
          description="Orders will appear here as students purchase paid courses."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {items.map((order) => (
            <div
              key={order.id}
              className="flex flex-col gap-3 rounded-lg border bg-card p-4 text-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold">
                      {order.order_number}
                    </span>
                    <span className="font-medium">{order.course_title}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Student: {order.user_name ?? "Unknown"} (
                    {order.user_email ?? order.user_id})
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {order.provider} · NPR{" "}
                    {Number(order.amount_npr).toLocaleString()} ·{" "}
                    {new Date(order.created_at).toLocaleString()}
                    {order.manual_reference
                      ? ` · Bank Ref: ${order.manual_reference}`
                      : ""}
                  </p>
                  {order.refund_reason ? (
                    <p className="text-xs text-destructive">
                      Refund reason: {order.refund_reason}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge
                    label={order.status}
                    tone={
                      order.status === "PAID"
                        ? "success"
                        : order.status === "PENDING"
                          ? "warning"
                          : "danger"
                    }
                  />
                  {order.status === "PENDING" &&
                  order.provider === "MANUAL_BANK" ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        disabled={verifyMutation.isPending}
                        onClick={() => verifyMutation.mutate(order.id)}
                      >
                        Approve Transfer
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={rejectMutation.isPending}
                        onClick={() => rejectMutation.mutate(order.id)}
                      >
                        Reject
                      </Button>
                    </>
                  ) : null}
                  {order.status === "PAID" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        setRefundOrderId(
                          refundOrderId === order.id ? null : order.id
                        );
                        setRefundReason("");
                      }}
                    >
                      Issue Refund
                    </Button>
                  ) : null}
                </div>
              </div>

              {refundOrderId === order.id ? (
                <form
                  className="flex flex-wrap items-center gap-2 border-t pt-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (refundReason.trim().length < 3) {
                      toast.error("Please enter a refund reason (min 3 chars).");
                      return;
                    }
                    refundMutation.mutate({
                      orderId: order.id,
                      reason: refundReason.trim(),
                    });
                  }}
                >
                  <Input
                    placeholder="Reason for refund (revokes enrollment)..."
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    className="max-w-md"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    variant="destructive"
                    disabled={refundMutation.isPending}
                  >
                    {refundMutation.isPending
                      ? "Refunding..."
                      : "Confirm Refund"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setRefundOrderId(null)}
                  >
                    Cancel
                  </Button>
                </form>
              ) : null}
            </div>
          ))}

          {meta && meta.total_pages > 1 ? (
            <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
              <span>
                Page {meta.page} of {meta.total_pages} ({meta.total_items} orders)
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!meta.has_prev}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!meta.has_next}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export default function AdminOrdersPage() {
  return (
    <RequireAuth>
      <AdminOrdersContent />
    </RequireAuth>
  );
}
