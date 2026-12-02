"use client";

import { useState } from "react";
import Link from "next/link";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { ReceiptIcon } from "lucide-react";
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
import { CandidateShell } from "@/features/candidate-dashboard/components/candidate-shell";
import { WidgetBoundary } from "@/features/shared/components/widget-boundary";
import {
  formatRelativeTime,
  getOrderStatusMeta,
} from "@/features/shared/lib/status-semantics";
import { ApiError } from "@/lib/api-client";
import { fetchMyOrders, submitManualProof } from "@/lib/courses-client";
import type { OrderItem } from "@/types/portal";

const PROVIDER_LABELS: Record<OrderItem["provider"], string> = {
  ESEWA: "eSewa",
  KHALTI: "Khalti",
  MANUAL_BANK: "Bank Transfer",
};

function OrdersContent() {
  const queryClient = useQueryClient();
  const ordersQuery = useSuspenseQuery({
    queryKey: ["my-orders"],
    queryFn: () => fetchMyOrders(),
  });

  const [selectedOrder, setSelectedOrder] = useState<OrderItem | null>(null);
  const [manualRef, setManualRef] = useState("");
  const [manualNote, setManualNote] = useState("");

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
    onSuccess: (updated) => {
      toast.success("Bank transfer reference submitted.");
      setSelectedOrder(updated);
      setManualRef("");
      setManualNote("");
      void queryClient.invalidateQueries({ queryKey: ["my-orders"] });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Failed to submit bank transfer reference."
      );
    },
  });

  const orders = ordersQuery.data;

  if (orders.length === 0) {
    return (
      <EmptyState
        icon={ReceiptIcon}
        title="No course orders yet"
        description="Your eSewa, Khalti, and bank transfer receipts will appear here."
        action={
          <Button asChild>
            <Link href="/courses">Browse Courses</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      {orders.map((order) => {
        const meta = getOrderStatusMeta(order.status);
        return (
          <Card
            key={order.id}
            onClick={() => {
              setSelectedOrder(order);
              setManualRef(order.manual_reference ?? "");
              setManualNote(order.manual_note ?? "");
            }}
            className="cursor-pointer border-border bg-card transition-colors hover:border-primary/40"
          >
            <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-medium text-foreground">
                    {order.order_number}
                  </span>
                  <StatusBadge
                    label={PROVIDER_LABELS[order.provider]}
                    tone="neutral"
                  />
                  <StatusBadge label={meta.label} tone={meta.tone} />
                </div>
                <p className="text-sm font-medium text-foreground">
                  {order.course_title}
                </p>
                <p className="text-xs text-muted-foreground">
                  NPR {Number(order.amount_npr).toLocaleString()} ·{" "}
                  {formatRelativeTime(order.created_at)}
                </p>
              </div>

              <Button variant="outline" size="sm">
                View Receipt
              </Button>
            </CardContent>
          </Card>
        );
      })}

      {/* Slide-over Order & Receipt Drawer */}
      <Sheet
        open={Boolean(selectedOrder)}
        onOpenChange={(open) => {
          if (!open) setSelectedOrder(null);
        }}
      >
        <SheetContent side="right" className="flex flex-col gap-0 p-0 sm:max-w-lg">
          <SheetHeader className="border-b border-border px-6 py-4">
            <SheetTitle>
              Order {selectedOrder?.order_number}
            </SheetTitle>
            <SheetDescription>
              {selectedOrder?.course_title}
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
                  <span className="font-medium">
                    {PROVIDER_LABELS[selectedOrder.provider]}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Amount</span>
                  <span className="font-medium">
                    NPR {Number(selectedOrder.amount_npr).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Created</span>
                  <span>
                    {new Date(selectedOrder.created_at).toLocaleString()}
                  </span>
                </div>
                {selectedOrder.paid_at ? (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Paid At</span>
                    <span>
                      {new Date(selectedOrder.paid_at).toLocaleString()}
                    </span>
                  </div>
                ) : null}
              </div>

              {selectedOrder.provider === "MANUAL_BANK" &&
              selectedOrder.status === "PENDING" ? (
                <div className="space-y-3 rounded-lg border border-border p-4">
                  <p className="text-xs font-medium text-foreground">
                    Submit / Update Bank Transfer Proof
                  </p>
                  <div className="space-y-1.5">
                    <Label htmlFor="order-manual-ref">
                      Transaction Reference *
                    </Label>
                    <Input
                      id="order-manual-ref"
                      value={manualRef}
                      onChange={(e) => setManualRef(e.target.value)}
                      placeholder="e.g. TXN-2026-99881"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="order-manual-note">Note (optional)</Label>
                    <Input
                      id="order-manual-note"
                      value={manualNote}
                      onChange={(e) => setManualNote(e.target.value)}
                      placeholder="Bank name or depositor name"
                    />
                  </div>
                  <Button
                    size="sm"
                    disabled={!manualRef.trim() || proofMutation.isPending}
                    onClick={() =>
                      proofMutation.mutate({
                        orderId: selectedOrder.id,
                        reference: manualRef.trim(),
                        note: manualNote.trim(),
                      })
                    }
                  >
                    Submit Transfer Reference
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          <SheetFooter className="border-t border-border px-6 py-4">
            {selectedOrder?.status === "PAID" ? (
              <Button size="sm" asChild>
                <Link
                  href={`/dashboard/courses/${selectedOrder.course_slug}/learn`}
                >
                  Go to Course
                </Link>
              </Button>
            ) : null}
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function OrdersSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-24 w-full rounded-xl" />
      ))}
    </div>
  );
}

export function CandidateOrdersView() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;

  return (
    <CandidateShell
      title="Orders & Receipts"
      description="Review your course purchases, payment gateway status, and bank transfer proofs."
    >
      <WidgetBoundary
        fallback={<OrdersSkeleton />}
        errorTitle="Unable to load orders"
      >
        <OrdersContent />
      </WidgetBoundary>
    </CandidateShell>
  );
}
