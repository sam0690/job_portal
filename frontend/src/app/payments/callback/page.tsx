"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2Icon, Loader2Icon, XCircleIcon } from "lucide-react";
import { RequireAuth } from "@/components/auth/require-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiError } from "@/lib/api-client";
import { verifyPaymentCallback } from "@/lib/courses-client";
import type { PaymentVerifyResponse } from "@/types/portal";

function CallbackContent() {
  const searchParams = useSearchParams();
  const providerParam = searchParams.get("provider")?.toUpperCase();
  const pidx = searchParams.get("pidx");
  const data = searchParams.get("data");
  const orderId =
    searchParams.get("order_id") ?? searchParams.get("purchase_order_id");
  const provider = providerParam || (pidx ? "KHALTI" : data ? "ESEWA" : "");

  const [status, setStatus] = useState<"verifying" | "success" | "error">(
    provider ? "verifying" : "error"
  );
  const [result, setResult] = useState<PaymentVerifyResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>(
    provider
      ? "Payment verification failed."
      : "Missing payment provider in callback URL."
  );
  const startedRef = useRef(false);

  useEffect(() => {
    if (!provider || startedRef.current) return;
    startedRef.current = true;

    const rawParams: Record<string, string> = {};
    searchParams.forEach((value, key) => {
      rawParams[key] = value;
    });

    verifyPaymentCallback(provider, {
      order_id: orderId,
      data,
      pidx,
      raw_params: rawParams,
    })
      .then((res) => {
        setResult(res);
        setStatus("success");
      })
      .catch((err) => {
        setStatus("error");
        setErrorMessage(
          err instanceof ApiError
            ? err.message
            : "We could not verify your payment. Please contact support or retry."
        );
      });
  }, [data, orderId, pidx, provider, searchParams]);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 py-16 sm:px-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {status === "verifying" ? (
              <>
                <Loader2Icon className="size-5 animate-spin text-primary" />
                <span>Verifying Payment...</span>
              </>
            ) : status === "success" ? (
              <>
                <CheckCircle2Icon className="size-5 text-emerald-600" />
                <span>Payment Verified</span>
              </>
            ) : (
              <>
                <XCircleIcon className="size-5 text-destructive" />
                <span>Verification Failed</span>
              </>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm">
          {status === "verifying" ? (
            <p className="text-muted-foreground">
              Please wait while we confirm your payment with the gateway.
            </p>
          ) : status === "success" && result ? (
            <>
              <p className="text-muted-foreground">
                Order <strong>{result.order.order_number}</strong> for{" "}
                <strong>{result.order.course_title}</strong> (NPR{" "}
                {Number(result.order.amount_npr).toLocaleString()}) is confirmed.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button asChild>
                  <Link href={`/dashboard/courses/${result.order.course_slug}/learn`}>
                    Start Learning
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/dashboard/orders">View Orders</Link>
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-muted-foreground">{errorMessage}</p>
              <div className="flex flex-wrap gap-3">
                <Button asChild variant="outline">
                  <Link href="/dashboard/orders">Go to My Orders</Link>
                </Button>
                <Button asChild>
                  <Link href="/courses">Browse Courses</Link>
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function PaymentCallbackPage() {
  return (
    <RequireAuth>
      <Suspense
        fallback={
          <div className="mx-auto w-full max-w-xl px-4 py-16 text-sm text-muted-foreground">
            Loading payment verification...
          </div>
        }
      >
        <CallbackContent />
      </Suspense>
    </RequireAuth>
  );
}
