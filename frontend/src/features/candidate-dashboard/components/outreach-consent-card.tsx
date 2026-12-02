"use client";

import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ShieldCheckIcon } from "lucide-react";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import { useCandidateConsentsSuspense } from "@/features/candidate-dashboard/hooks/use-candidate-dashboard";
import { ApiError } from "@/lib/api-client";
import { updateMyConsent } from "@/lib/candidate-client";

export function OutreachConsentCard() {
  const queryClient = useQueryClient();
  const consentsQuery = useCandidateConsentsSuspense();
  const granted = consentsQuery.data.recruitment_outreach;

  const toggleMutation = useMutation({
    mutationFn: (nextValue: boolean) =>
      updateMyConsent("RECRUITMENT_OUTREACH", nextValue),
    onSuccess: (updated) => {
      queryClient.setQueryData(["candidate-consents"], updated);
      toast.success(
        updated.recruitment_outreach
          ? "Recruitment outreach enabled"
          : "Recruitment outreach paused"
      );
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Failed to update outreach consent"
      );
    },
  });

  return (
    <Card className="border-border bg-card">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheckIcon className="size-4 text-primary" />
            <CardTitle>Recruitment Outreach</CardTitle>
          </div>
          <StatusBadge
            label={granted ? "Active" : "Paused"}
            tone={granted ? "success" : "neutral"}
          />
        </div>
        <CardDescription>
          Allow vetted recruiters to discover your profile and contact you about matching roles.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-foreground">
              Outreach Consent
            </p>
            <p className="text-xs text-muted-foreground">
              {granted
                ? "Visible in internal talent pool"
                : "Hidden from proactive outreach"}
            </p>
          </div>
          <Switch
            aria-label="Toggle recruitment outreach consent"
            checked={granted}
            disabled={toggleMutation.isPending}
            onCheckedChange={(checked) => toggleMutation.mutate(checked)}
          />
        </div>
        <Link
          href="/dashboard/privacy"
          className="inline-block text-xs font-medium text-primary hover:underline"
        >
          Manage full privacy &amp; data settings &rarr;
        </Link>
      </CardContent>
    </Card>
  );
}
