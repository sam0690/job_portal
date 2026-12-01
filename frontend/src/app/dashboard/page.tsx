"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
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
import { fetchMyCVs, fetchMyProfile } from "@/lib/candidate-client";

function DashboardContent() {
  const { user, isAuthenticated } = useAuth();

  const profileQuery = useQuery({
    queryKey: ["candidate-profile"],
    queryFn: () => fetchMyProfile(),
    enabled: isAuthenticated,
  });

  const cvsQuery = useQuery({
    queryKey: ["candidate-cvs"],
    queryFn: () => fetchMyCVs(),
    enabled: isAuthenticated,
  });

  if (!user) return null;

  const completeness = profileQuery.data?.profile_completeness ?? 0;
  const verifiedCvs =
    cvsQuery.data?.filter((cv) => cv.upload_status === "VERIFIED") ?? [];
  const defaultCv = verifiedCvs.find((cv) => cv.is_default);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Candidate Dashboard
          </h1>
          <p className="text-sm text-muted-foreground">
            Signed in as {user.full_name} ({user.email})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary">{user.role}</Badge>
          {user.email_verified_at ? (
            <Badge variant="default">Email Verified</Badge>
          ) : (
            <Badge variant="destructive">Email Unverified</Badge>
          )}
        </div>
      </div>

      <DashboardNav />

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Profile Completeness</CardTitle>
            <CardDescription>
              Complete your profile to stand out to recruiters.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-semibold">{completeness}%</span>
              <span className="text-xs text-muted-foreground">
                {profileQuery.data?.is_open_to_work
                  ? "Open to work"
                  : "Not open to work"}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${completeness}%` }}
              />
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/profile">Edit Profile</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>CVs & Resumes</CardTitle>
            <CardDescription>
              Private PDF CVs stored securely with short-lived access links.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <div>
              <span className="text-muted-foreground">Verified CVs: </span>
              <span className="font-medium">{verifiedCvs.length}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Default CV: </span>
              <span className="font-medium">
                {defaultCv ? `${defaultCv.title} (v${defaultCv.version_number})` : "None"}
              </span>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/cvs">Manage CVs</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Account & Privacy</CardTitle>
            <CardDescription>
              Manage recruitment outreach consent and account settings.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <div className="text-muted-foreground">
              {!user.email_verified_at
                ? "Please verify your email address before applying for jobs."
                : "Your email is verified and ready for job applications."}
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/privacy">Privacy Settings</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <RequireAuth>
      <DashboardContent />
    </RequireAuth>
  );
}
