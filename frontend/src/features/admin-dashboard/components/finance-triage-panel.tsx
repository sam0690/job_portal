"use client";

import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRightIcon, CheckIcon, ReceiptIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { useAdminPendingOrdersSuspense } from "@/features/admin-dashboard/hooks/use-admin-dashboard";
import {
  formatRelativeTime,
  getOrderStatusMeta,
} from "@/features/shared/lib/status-semantics";
import { verifyAdminManualOrder } from "@/lib/admin-client";
import { ApiError } from "@/lib/api-client";

export function FinanceTriagePanel() {
  const queryClient = useQueryClient();
  const ordersQuery = useAdminPendingOrdersSuspense();
  const pendingOrders = ordersQuery.data.items.slice(0, 5);

  const approveMutation = useMutation({
    mutationFn: (orderId: string) => verifyAdminManualOrder(orderId),
    onSuccess: () => {
      toast.success("Manual payment approved and enrollment unlocked.");
      void queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      void queryClient.invalidateQueries({
        queryKey: ["admin-analytics-summary"],
      });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Approval failed.");
    },
  });

  return (
    <Card className="border-border bg-card">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ReceiptIcon className="size-4 text-primary" />
            <div>
              <CardTitle>Finance &amp; Payment Verifications</CardTitle>
              <CardDescription>
                Pending eSewa, Khalti, and manual bank transfer orders.
              </CardDescription>
            </div>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link href="/admin/orders">
              Manage Orders
              <ArrowRightIcon className="size-3.5" />
            </Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {pendingOrders.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
            All payment verifications are up to date.
          </p>
        ) : (
          pendingOrders.map((order) => {
            const meta = getOrderStatusMeta(order.status);
            return (
              <div
                key={order.id}
                className="flex flex-col gap-2 rounded-lg border border-border p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-medium text-foreground">
                      {order.order_number}
                    </span>
                    <StatusBadge label={order.provider} tone="neutral" />
                    <StatusBadge label={meta.label} tone={meta.tone} />
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {order.course_title} · NPR{" "}
                    {Number(order.amount_npr).toLocaleString()} ·{" "}
                    {formatRelativeTime(order.created_at)}
                  </p>
                  {order.manual_reference ? (
                    <p className="font-mono text-[11px] text-muted-foreground">
                      Ref: {order.manual_reference}
                    </p>
                  ) : null}
                </div>

                {order.provider === "MANUAL_BANK" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={approveMutation.isPending}
                    onClick={() => approveMutation.mutate(order.id)}
                    className="shrink-0"
                  >
                    <CheckIcon className="size-3.5" />
                    Verify Transfer
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    asChild
                    className="shrink-0"
                  >
                    <Link href="/admin/orders">Inspect</Link>
                  </Button>
                )}
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
