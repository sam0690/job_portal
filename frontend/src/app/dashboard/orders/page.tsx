"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ReceiptIcon } from "lucide-react";
import { toast } from "sonner";
import { RequireAuth } from "@/components/auth/require-auth";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { ApiError } from "@/lib/api-client";
import { fetchMyOrders, submitManualProof } from "@/lib/courses-client";
import { isServiceUnavailableError } from "@/lib/jobs-client";

function OrdersContent() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [manualRef, setManualRef] = useState("");
  const [manualNote, setManualNote] = useState("");

  const ordersQuery = useQuery({
    queryKey: ["my-orders"],
    queryFn: () => fetchMyOrders(),
    enabled: isAuthenticated,
    retry: false,
  });

  const proofMutation = useMutation({
    mutationFn: ({
      orderId,
      reference,
      note,
    }: {
      orderId: string;
      reference: string;
      note: string;
    }) =>
      submitManualProof(orderId, {
        manual_reference: reference,
        manual_note: note || undefined,
      }),
    onSuccess: () => {
      toast.success("Bank transfer reference submitted.");
      setEditingOrderId(null);
      setManualRef("");
      setManualNote("");
      queryClient.invalidateQueries({ queryKey: ["my-orders"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Failed to submit bank transfer reference."
      );
    },
  });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader
        title="Orders & Receipts"
        description="Review your course purchases and payment verification status."
      />
      <DashboardNav />

      {ordersQuery.isLoading ? (
        <CardListSkeleton count={3} />
      ) : ordersQuery.isError ? (
        isServiceUnavailableError(ordersQuery.error) ? (
          <EmptyState
            icon={ReceiptIcon}
            title="Orders history is not available yet"
            description="Your purchase receipts will appear here once the commerce API (/api/v1/orders/me) is enabled."
            action={
              <Button asChild variant="outline">
                <Link href="/courses">Browse Courses</Link>
              </Button>
            }
          />
        ) : (
          <ErrorBanner
            message="Failed to load order history."
            onRetry={() => ordersQuery.refetch()}
          />
        )
      ) : (ordersQuery.data ?? []).length === 0 ? (
        <EmptyState
          icon={ReceiptIcon}
          title="No orders yet"
          description="You have not purchased any paid courses yet."
          action={
            <Button asChild>
              <Link href="/courses">Explore Courses</Link>
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          {ordersQuery.data?.map((order) => (
            <div
              key={order.id}
              className="flex flex-col gap-3 rounded-lg border bg-card p-4 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-muted-foreground">
                      {order.order_number}
                    </span>
                    <Link
                      href={`/courses/${order.course_slug}`}
                      className="font-medium hover:underline"
                    >
                      {order.course_title}
                    </Link>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {order.provider} · NPR{" "}
                    {Number(order.amount_npr).toLocaleString()} ·{" "}
                    {new Date(order.created_at).toLocaleDateString()}
                    {order.manual_reference
                      ? ` · Ref: ${order.manual_reference}`
                      : ""}
                  </p>
                  {order.refund_reason ? (
                    <p className="text-xs text-destructive">
                      Refund reason: {order.refund_reason}
                    </p>
                  ) : null}
                </div>

                <div className="flex items-center gap-2">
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
                  {order.status === "PAID" ? (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/dashboard/courses/${order.course_slug}/learn`}>
                        Go to Course
                      </Link>
                    </Button>
                  ) : null}
                  {order.status === "PENDING" &&
                  order.provider === "MANUAL_BANK" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditingOrderId(
                          editingOrderId === order.id ? null : order.id
                        );
                        setManualRef(order.manual_reference ?? "");
                        setManualNote(order.manual_note ?? "");
                      }}
                    >
                      {order.manual_reference
                        ? "Update Reference"
                        : "Submit Reference"}
                    </Button>
                  ) : null}
                </div>
              </div>

              {editingOrderId === order.id ? (
                <form
                  className="flex flex-wrap items-end gap-2 border-t pt-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!manualRef.trim()) {
                      toast.error("Please enter a bank transfer reference.");
                      return;
                    }
                    proofMutation.mutate({
                      orderId: order.id,
                      reference: manualRef.trim(),
                      note: manualNote.trim(),
                    });
                  }}
                >
                  <Input
                    placeholder="Bank Voucher / Reference ID"
                    value={manualRef}
                    onChange={(e) => setManualRef(e.target.value)}
                    className="max-w-xs"
                  />
                  <Input
                    placeholder="Optional note"
                    value={manualNote}
                    onChange={(e) => setManualNote(e.target.value)}
                    className="max-w-xs"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={proofMutation.isPending}
                  >
                    {proofMutation.isPending ? "Saving..." : "Save"}
                  </Button>
                </form>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function OrdersPage() {
  return (
    <RequireAuth>
      <OrdersContent />
    </RequireAuth>
  );
}
