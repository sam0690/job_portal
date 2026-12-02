"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2Icon, XCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ApiError, apiFetch } from "@/lib/api-client";
import type { MessageResponse } from "@/types/auth";

const verificationRequests = new Map<string, Promise<MessageResponse>>();

function verifyEmailOnce(token: string): Promise<MessageResponse> {
  const existing = verificationRequests.get(token);
  if (existing) return existing;

  const request = apiFetch<MessageResponse>("/api/v1/auth/verify-email", {
    method: "POST",
    body: { token },
  });
  verificationRequests.set(token, request);
  return request;
}

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [status, setStatus] = useState<"loading" | "success" | "error">(
    token ? "loading" : "error"
  );
  const [message, setMessage] = useState<string>(
    token
      ? "Verifying your email address..."
      : "Verification token is missing from the URL."
  );

  useEffect(() => {
    if (!token) return;
    let active = true;

    void (async () => {
      try {
        const res = await verifyEmailOnce(token);
        if (active) {
          setStatus("success");
          setMessage(res.message);
        }
      } catch (error) {
        if (active) {
          setStatus("error");
          setMessage(
            error instanceof ApiError
              ? error.message
              : "Verification failed or token expired."
          );
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [token]);

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Email Verification</CardTitle>
        <CardDescription>
          Confirming your TechSphere Portal email address.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex items-center gap-3 text-sm">
        {status === "success" && (
          <CheckCircle2Icon className="size-5 shrink-0 text-emerald-600" />
        )}
        {status === "error" && (
          <XCircleIcon className="size-5 shrink-0 text-destructive" />
        )}
        <span>{message}</span>
      </CardContent>
      <CardFooter>
        <Button asChild className="w-full" disabled={status === "loading"}>
          <Link href="/login">Continue to Sign in</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl items-center justify-center px-4 py-16 sm:px-6">
      <Suspense fallback={<div className="text-sm text-muted-foreground">Verifying...</div>}>
        <VerifyEmailContent />
      </Suspense>
    </div>
  );
}
