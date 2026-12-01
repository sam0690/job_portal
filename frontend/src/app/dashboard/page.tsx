"use client";

import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

function DashboardContent() {
  const { user } = useAuth();
  if (!user) return null;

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

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Account Status</CardTitle>
            <CardDescription>
              Your authentication session is active with HttpOnly refresh
              rotation.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            <div>
              <span className="text-muted-foreground">Account ID: </span>
              <span className="font-mono text-xs">{user.id}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Phone: </span>
              <span>{user.phone ?? "Not provided"}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Upcoming Modules</CardTitle>
            <CardDescription>
              Candidate Profile, CVs, Job Applications, and Course Enrollments
              will appear here in Milestones 2–6.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {!user.email_verified_at
              ? "Please verify your email address before applying for jobs."
              : "Your email is verified and ready for job applications."}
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
