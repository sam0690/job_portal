"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RequireAuth } from "@/components/auth/require-auth";
import { DashboardNav } from "@/components/dashboard/dashboard-nav";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api-client";
import {
  deleteMyAccount,
  fetchMyConsents,
  updateMyConsent,
} from "@/lib/candidate-client";
import type { ConsentType } from "@/types/candidate";

function PrivacyContent() {
  const router = useRouter();
  const { isAuthenticated, logout } = useAuth();
  const queryClient = useQueryClient();
  const [deletePassword, setDeletePassword] = useState("");

  const consentsQuery = useQuery({
    queryKey: ["candidate-consents"],
    queryFn: () => fetchMyConsents(),
    enabled: isAuthenticated,
  });

  const consentMutation = useMutation({
    mutationFn: ({
      consentType,
      granted,
    }: {
      consentType: ConsentType;
      granted: boolean;
    }) => updateMyConsent(consentType, granted),
    onSuccess: (updated) => {
      queryClient.setQueryData(["candidate-consents"], updated);
      toast.success("Consent preference recorded");
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Failed to update consent");
    },
  });

  const deleteAccountMutation = useMutation({
    mutationFn: (password: string) => deleteMyAccount(password),
    onSuccess: async () => {
      toast.success("Your account has been deleted and anonymized");
      await logout();
      router.push("/");
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Failed to delete account");
    },
  });

  const summary = consentsQuery.data;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Privacy & Data Governance
        </h1>
        <p className="text-sm text-muted-foreground">
          Control recruitment outreach permissions and manage your personal data.
        </p>
      </div>

      <DashboardNav />

      <Card>
        <CardHeader>
          <CardTitle>Recruitment Outreach Consent</CardTitle>
          <CardDescription>
            Separate from active job applications. When granted, internal recruiters may discover your profile in the talent pool.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium">Current status:</span>
            {summary?.recruitment_outreach ? (
              <Badge variant="default">Granted</Badge>
            ) : (
              <Badge variant="secondary">Not Granted</Badge>
            )}
          </div>
          <Button
            variant={summary?.recruitment_outreach ? "outline" : "default"}
            disabled={consentMutation.isPending || consentsQuery.isLoading}
            onClick={() =>
              consentMutation.mutate({
                consentType: "RECRUITMENT_OUTREACH",
                granted: !summary?.recruitment_outreach,
              })
            }
          >
            {summary?.recruitment_outreach
              ? "Withdraw Outreach Consent"
              : "Grant Outreach Consent"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Consent Audit History</CardTitle>
          <CardDescription>
            Append-only log of your versioned privacy and outreach decisions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {(summary?.history ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No consent events recorded yet.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {summary?.history.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{item.consent_type}</span>
                    <Badge variant="outline">v{item.policy_version}</Badge>
                    <Badge variant={item.granted ? "default" : "secondary"}>
                      {item.granted ? "Granted" : "Withdrawn"}
                    </Badge>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {new Date(item.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-destructive/50">
        <CardHeader>
          <CardTitle className="text-destructive">Danger Zone — Delete Account</CardTitle>
          <CardDescription>
            Permanently anonymizes your account, deletes your candidate profile, and removes all uploaded CVs from Backblaze B2. This action cannot be undone.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!deletePassword) return;
              deleteAccountMutation.mutate(deletePassword);
            }}
            className="flex max-w-md flex-col gap-3"
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="delete-password">Confirm your password</Label>
              <Input
                id="delete-password"
                type="password"
                placeholder="Enter current password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
              />
            </div>
            <div>
              <Button
                type="submit"
                variant="destructive"
                disabled={!deletePassword || deleteAccountMutation.isPending}
              >
                {deleteAccountMutation.isPending
                  ? "Deleting Account..."
                  : "Permanently Delete Account"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function PrivacyPage() {
  return (
    <RequireAuth>
      <PrivacyContent />
    </RequireAuth>
  );
}
