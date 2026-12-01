"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  Building2Icon,
  CheckCircle2Icon,
  CreditCardIcon,
  LockIcon,
  WalletIcon,
} from "lucide-react";
import { toast } from "sonner";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { ApiError } from "@/lib/api-client";
import {
  createOrder,
  fetchMyEnrollments,
  fetchPublicCourseBySlug,
} from "@/lib/courses-client";
import type { OrderInitiationResponse, PaymentProvider } from "@/types/portal";

const PROVIDERS: Array<{
  id: PaymentProvider;
  label: string;
  description: string;
  icon: typeof WalletIcon;
}> = [
  {
    id: "ESEWA",
    label: "eSewa Mobile Wallet",
    description: "Instant online verification via eSewa ePay.",
    icon: WalletIcon,
  },
  {
    id: "KHALTI",
    label: "Khalti Digital Wallet",
    description: "Pay with Khalti wallet, eBanking, or cards.",
    icon: CreditCardIcon,
  },
  {
    id: "MANUAL_BANK",
    label: "Manual Bank Transfer",
    description:
      "Deposit or transfer to our bank account and submit your voucher reference for admin approval.",
    icon: Building2Icon,
  },
];

function CheckoutContent() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const slug = params?.slug ?? "";

  const [provider, setProvider] = useState<PaymentProvider>("ESEWA");
  const [manualReference, setManualReference] = useState("");
  const [manualNote, setManualNote] = useState("");
  const [initiation, setInitiation] = useState<OrderInitiationResponse | null>(
    null
  );
  const esewaFormRef = useRef<HTMLFormElement | null>(null);

  const courseQuery = useQuery({
    queryKey: ["course-detail", slug],
    queryFn: () => fetchPublicCourseBySlug(slug),
    enabled: Boolean(slug),
  });

  const enrollmentsQuery = useQuery({
    queryKey: ["my-enrollments"],
    queryFn: () => fetchMyEnrollments(),
    enabled: isAuthenticated,
    retry: false,
  });

  const activeEnrollment = (enrollmentsQuery.data ?? []).find(
    (item) => item.course_slug === slug && item.status === "ACTIVE"
  );

  useEffect(() => {
    if (initiation?.form_action_url && initiation?.form_fields && esewaFormRef.current) {
      esewaFormRef.current.submit();
    }
  }, [initiation]);

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      if (!courseQuery.data) {
        throw new Error("Course not loaded");
      }
      return createOrder({
        course_id: courseQuery.data.id,
        provider,
        manual_reference:
          provider === "MANUAL_BANK" && manualReference.trim()
            ? manualReference.trim()
            : undefined,
        manual_note:
          provider === "MANUAL_BANK" && manualNote.trim()
            ? manualNote.trim()
            : undefined,
      });
    },
    onSuccess: (res) => {
      if (res.redirect_url) {
        window.location.assign(res.redirect_url);
        return;
      }
      if (res.form_action_url && res.form_fields) {
        setInitiation(res);
        return;
      }
      setInitiation(res);
      toast.success("Manual bank order created. We will verify your transfer shortly.");
    },
    onError: (err) => {
      const msg =
        err instanceof ApiError ? err.message : "Could not initiate checkout.";
      toast.error(msg);
    },
  });

  const gatewayError = searchParams.get("error");

  if (courseQuery.isLoading) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6">
        <CardListSkeleton count={2} />
      </div>
    );
  }

  if (courseQuery.isError || !courseQuery.data) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6">
        <ErrorBanner
          message="Unable to load course checkout."
          onRetry={() => courseQuery.refetch()}
        />
      </div>
    );
  }

  const course = courseQuery.data;

  if (course.is_free) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
        <PageHeader
          title="Free Course"
          description="This course does not require payment."
        />
        <Button asChild className="w-fit">
          <Link href={`/courses/${course.slug}`}>Back to Course</Link>
        </Button>
      </div>
    );
  }

  if (activeEnrollment) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
        <Card>
          <CardContent className="flex flex-col gap-4 py-8">
            <div className="flex items-center gap-2 text-emerald-600">
              <CheckCircle2Icon className="size-5" />
              <span className="font-semibold">You are already enrolled!</span>
            </div>
            <p className="text-sm text-muted-foreground">
              You already have active access to <strong>{course.title}</strong>.
            </p>
            <Button asChild className="w-fit">
              <Link href={`/dashboard/courses/${course.slug}/learn`}>
                Go to Course Player
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div>
        <Link
          href={`/courses/${course.slug}`}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" />
          Back to {course.title}
        </Link>
      </div>

      <PageHeader
        title="Course Checkout"
        description="Choose your preferred payment method to unlock full course access."
      />

      {gatewayError ? (
        <ErrorBanner message="Payment was cancelled or failed at the gateway. You can try again below." />
      ) : null}

      {initiation?.manual_instructions ? (
        <Card className="border-primary/40">
          <CardHeader>
            <CardTitle>Manual Bank Transfer Instructions</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm">
            <p className="text-muted-foreground">
              Your order <strong>{initiation.order.order_number}</strong> is pending
              admin verification. Please transfer{" "}
              <strong>
                NPR {Number(initiation.manual_instructions.amount_npr).toLocaleString()}
              </strong>{" "}
              to:
            </p>
            <div className="grid gap-2 rounded-lg border bg-muted/40 p-4 sm:grid-cols-2">
              <div>
                <span className="text-xs text-muted-foreground">Bank Name</span>
                <p className="font-medium">{initiation.manual_instructions.bank_name}</p>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">Account Name</span>
                <p className="font-medium">{initiation.manual_instructions.account_name}</p>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">Account Number</span>
                <p className="font-mono font-medium">
                  {initiation.manual_instructions.account_number}
                </p>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">Branch</span>
                <p className="font-medium">{initiation.manual_instructions.branch}</p>
              </div>
              <div className="sm:col-span-2">
                <span className="text-xs text-muted-foreground">
                  Remarks / Reference Code
                </span>
                <p className="font-mono font-semibold text-primary">
                  {initiation.manual_instructions.reference_code}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => router.push("/dashboard/orders")}>
                View My Orders
              </Button>
              <Button asChild variant="outline">
                <Link href={`/courses/${course.slug}`}>Return to Course</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="flex flex-col gap-4 lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle>Select Payment Method</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {PROVIDERS.map((item) => {
                  const Icon = item.icon;
                  const selected = provider === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setProvider(item.id)}
                      className={`flex items-start gap-3 rounded-lg border p-4 text-left transition-colors ${
                        selected
                          ? "border-primary bg-primary/5"
                          : "hover:bg-muted/50"
                      }`}
                    >
                      <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
                      <div className="flex-1">
                        <p className="font-medium">{item.label}</p>
                        <p className="text-xs text-muted-foreground">
                          {item.description}
                        </p>
                      </div>
                    </button>
                  );
                })}

                {provider === "MANUAL_BANK" ? (
                  <div className="mt-2 flex flex-col gap-3 rounded-lg border bg-muted/30 p-4">
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="manual-ref">
                        Bank Voucher / Transaction Reference (optional now)
                      </Label>
                      <Input
                        id="manual-ref"
                        placeholder="e.g. TXN-987654321"
                        value={manualReference}
                        onChange={(e) => setManualReference(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="manual-note">Note for Admin (optional)</Label>
                      <Input
                        id="manual-note"
                        placeholder="Bank name or depositor name"
                        value={manualNote}
                        onChange={(e) => setManualNote(e.target.value)}
                      />
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-1">
            <Card>
              <CardHeader>
                <CardTitle>Order Summary</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4 text-sm">
                <div>
                  <p className="font-semibold">{course.title}</p>
                  <p className="text-xs text-muted-foreground">
                    Instructor: {course.instructor_name}
                  </p>
                </div>
                <div className="flex items-center justify-between border-t pt-3">
                  <span className="text-muted-foreground">Course Price</span>
                  <span className="text-lg font-bold">
                    NPR {Number(course.price_npr).toLocaleString()}
                  </span>
                </div>
                <Button
                  type="button"
                  className="w-full"
                  disabled={checkoutMutation.isPending}
                  onClick={() => checkoutMutation.mutate()}
                >
                  <LockIcon className="mr-2 size-4" />
                  {checkoutMutation.isPending
                    ? "Starting Checkout..."
                    : provider === "MANUAL_BANK"
                      ? "Create Bank Transfer Order"
                      : `Pay with ${provider === "ESEWA" ? "eSewa" : "Khalti"}`}
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {initiation?.form_action_url && initiation?.form_fields ? (
        <form
          ref={esewaFormRef}
          action={initiation.form_action_url}
          method="POST"
          className="hidden"
        >
          {Object.entries(initiation.form_fields).map(([key, value]) => (
            <input key={key} type="hidden" name={key} value={value} />
          ))}
        </form>
      ) : null}
    </div>
  );
}

export default function CourseCheckoutPage() {
  return (
    <RequireAuth>
      <CheckoutContent />
    </RequireAuth>
  );
}
