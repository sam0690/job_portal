"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ReceiptIcon } from "lucide-react";
import { RequireAuth } from "@/components/auth/require-auth";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { fetchMyOrders } from "@/lib/courses-client";
import { isServiceUnavailableError } from "@/lib/jobs-client";

function OrdersContent() {
  const { isAuthenticated } = useAuth();

  const ordersQuery = useQuery({
    queryKey: ["my-orders"],
    queryFn: () => fetchMyOrders(),
    enabled: isAuthenticated,
    retry: false,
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
              className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-4 text-sm"
            >
              <div>
                <p className="font-medium">{order.course_title}</p>
                <p className="text-xs text-muted-foreground">
                  {order.provider} · NPR {order.amount_npr.toLocaleString()} ·{" "}
                  {new Date(order.created_at).toLocaleDateString()}
                </p>
              </div>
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
