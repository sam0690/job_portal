import { BriefcaseIcon, GraduationCapIcon, ShieldCheckIcon } from "lucide-react";
import { HealthStatus } from "@/components/health-status";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function HomePage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-12 sm:px-6">
      <section className="flex flex-col gap-4">
        <Badge variant="secondary">Phase 0 · Foundation Ready</Badge>
        <h1 className="max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl">
          Admin-Managed Job &amp; Course Portal
        </h1>
        <p className="max-w-2xl text-base text-muted-foreground">
          Core monorepo workspace connecting Next.js App Router, FastAPI Modular
          Monolith, PostgreSQL 16, Redis 7, and ARQ background workers.
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <BriefcaseIcon className="size-5 text-muted-foreground" />
            <CardTitle>Job Board &amp; ATS</CardTitle>
            <CardDescription>
              Curated vacancies, structured candidate profiles, and private PDF
              CV management.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Scheduled for Milestones 2–4
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <GraduationCapIcon className="size-5 text-muted-foreground" />
            <CardTitle>Courses &amp; Commerce</CardTitle>
            <CardDescription>
              Structured modules, downloadable resources, and server-verified
              enrollments.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Scheduled for Milestones 5–6
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <ShieldCheckIcon className="size-5 text-muted-foreground" />
            <CardTitle>Identity &amp; Audit</CardTitle>
            <CardDescription>
              Argon2id auth, HttpOnly refresh token rotation, granular RBAC, and
              audit logs.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Scheduled for Milestone 1
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Platform Health</CardTitle>
          <CardDescription>
            Live readiness probe from Next.js through FastAPI to PostgreSQL and
            Redis.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <HealthStatus />
        </CardContent>
      </Card>
    </div>
  );
}
