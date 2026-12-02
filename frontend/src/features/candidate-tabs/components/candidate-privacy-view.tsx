"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { KeyRoundIcon, ShieldCheckIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { CandidateShell } from "@/features/candidate-dashboard/components/candidate-shell";
import { WidgetBoundary } from "@/features/shared/components/widget-boundary";
import { formatRelativeTime } from "@/features/shared/lib/status-semantics";
import { ApiError } from "@/lib/api-client";
import {
  deleteMyAccount,
  fetchMyConsents,
  updateMyConsent,
} from "@/lib/candidate-client";
import type { ConsentType } from "@/types/candidate";

function PrivacyContent() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const queryClient = useQueryClient();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");

  const consentsQuery = useSuspenseQuery({
    queryKey: ["candidate-consents"],
    queryFn: () => fetchMyConsents(),
  });

  const consents = consentsQuery.data;
  const outreachLatest = consents.latest["RECRUITMENT_OUTREACH"];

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
      toast.success("Consent preference updated");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to update consent"
      );
    },
  });

  const deleteAccountMutation = useMutation({
    mutationFn: (password: string) => deleteMyAccount(password),
    onSuccess: async () => {
      toast.success("Account deleted");
      await logout();
      router.replace("/");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to delete account"
      );
    },
  });

  return (
    <div className="space-y-6">
      {/* Prominent Recruitment Outreach Consent */}
      <Card className="border-border bg-card">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheckIcon className="size-4 text-primary" />
              <CardTitle>Recruitment Outreach Consent</CardTitle>
            </div>
            <StatusBadge
              label={consents.recruitment_outreach ? "Opted-In" : "Opted-Out"}
              tone={consents.recruitment_outreach ? "success" : "neutral"}
            />
          </div>
          <CardDescription>
            Control whether vetted internal recruiters can discover your profile
            in the talent pool and reach out for matching roles.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-surface/40 p-4">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-foreground">
                Allow Recruitment Outreach
              </p>
              <p className="text-xs text-muted-foreground">
                {outreachLatest
                  ? `Last updated ${formatRelativeTime(outreachLatest.created_at)} (policy ${outreachLatest.policy_version})`
                  : "Not yet configured"}
              </p>
            </div>
            <Switch
              aria-label="Allow recruitment outreach"
              checked={consents.recruitment_outreach}
              disabled={consentMutation.isPending}
              onCheckedChange={(granted) =>
                consentMutation.mutate({
                  consentType: "RECRUITMENT_OUTREACH",
                  granted,
                })
              }
            />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Account Security */}
        <Card className="border-border bg-card">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <KeyRoundIcon className="size-4 text-primary" />
              <CardTitle>Account Security</CardTitle>
            </div>
            <CardDescription>
              Manage your login credentials and email verification status.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-lg border border-border p-3 text-xs">
              <span className="text-muted-foreground">Email Status</span>
              <StatusBadge
                label={user?.email_verified_at ? "Verified" : "Unverified"}
                tone={user?.email_verified_at ? "success" : "warning"}
              />
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/forgot-password">Reset / Change Password</Link>
            </Button>
          </CardContent>
        </Card>

        {/* Data & Account Controls */}
        <Card className="border-rose-700/25 bg-card dark:border-rose-800/50">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Trash2Icon className="size-4 text-rose-600 dark:text-rose-400" />
              <CardTitle>Data &amp; Account Deletion</CardTitle>
            </div>
            <CardDescription>
              Permanently deactivate your account and anonymize personal profile
              data.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setDeleteOpen(true)}
            >
              Delete My Account
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Consent Audit History */}
      <Card className="border-border bg-card">
        <CardHeader className="pb-3">
          <CardTitle>Consent Audit Log</CardTitle>
          <CardDescription>
            Immutable record of your privacy and outreach consent changes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {consents.history.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No consent events recorded yet.
            </p>
          ) : (
            <div className="space-y-2">
              {consents.history.slice(0, 8).map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2 text-xs"
                >
                  <span className="font-medium text-foreground">
                    {rec.consent_type}
                  </span>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      label={rec.granted ? "Granted" : "Revoked"}
                      tone={rec.granted ? "success" : "danger"}
                    />
                    <span className="text-muted-foreground">
                      {formatRelativeTime(rec.created_at)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Delete Account Confirmation Modal */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm Account Deletion</DialogTitle>
            <DialogDescription>
              Enter your current password to permanently delete your account.
              This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="delete-account-password">Current Password</Label>
            <Input
              id="delete-account-password"
              type="password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={!deletePassword || deleteAccountMutation.isPending}
              onClick={() => deleteAccountMutation.mutate(deletePassword)}
            >
              Permanently Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PrivacySkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-36 w-full rounded-xl" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-36 w-full rounded-xl" />
        <Skeleton className="h-36 w-full rounded-xl" />
      </div>
    </div>
  );
}

export function CandidatePrivacyView() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;

  return (
    <CandidateShell
      title="Privacy & Data"
      description="Control recruitment outreach permissions, account security, and personal data."
    >
      <WidgetBoundary
        fallback={<PrivacySkeleton />}
        errorTitle="Unable to load privacy settings"
      >
        <PrivacyContent />
      </WidgetBoundary>
    </CandidateShell>
  );
}
