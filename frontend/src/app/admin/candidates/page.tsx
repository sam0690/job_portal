"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { DownloadIcon, SearchIcon, UsersIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { AdminNav } from "@/components/admin/admin-nav";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  fetchAdminCandidateDetail,
  fetchAdminCandidates,
  getAdminCandidateCvDownloadUrl,
} from "@/lib/admin-client";
import { ApiError } from "@/lib/api-client";

function CandidateDetailPanel({
  candidateId,
  onClose,
}: {
  candidateId: string;
  onClose: () => void;
}) {
  const { hasPermission } = useAuth();
  const canViewCv = hasPermission("candidates:view_cv");

  const detailQuery = useQuery({
    queryKey: ["admin-candidate-detail", candidateId],
    queryFn: () => fetchAdminCandidateDetail(candidateId),
  });

  const downloadMutation = useMutation({
    mutationFn: (cvId: string) =>
      getAdminCandidateCvDownloadUrl(candidateId, cvId),
    onSuccess: (res) => {
      window.open(res.download_url, "_blank", "noopener,noreferrer");
      toast.success(`Opening ${res.filename} (download audited)`);
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError ? err.message : "Failed to get CV download URL"
      ),
  });

  if (detailQuery.isLoading) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-muted-foreground">
          Loading candidate profile...
        </CardContent>
      </Card>
    );
  }
  if (detailQuery.isError || !detailQuery.data) {
    return (
      <ErrorBanner
        message="Failed to load candidate profile."
        onRetry={() => detailQuery.refetch()}
      />
    );
  }

  const c = detailQuery.data;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 border-b pb-4">
        <div className="space-y-1">
          <CardTitle className="text-lg">{c.full_name}</CardTitle>
          <p className="text-xs text-muted-foreground">
            {c.email}
            {c.location ? ` · ${c.location}` : ""}
            {c.years_of_experience !== null
              ? ` · ${c.years_of_experience} yrs exp`
              : ""}
          </p>
          {c.headline ? (
            <p className="text-sm text-foreground">{c.headline}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge
            label={c.is_open_to_work ? "Open to Work" : "Passive"}
            tone={c.is_open_to_work ? "success" : "neutral"}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close candidate details"
            onClick={onClose}
          >
            <XIcon className="size-4" />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-5 pt-5 text-sm">
        {c.summary ? (
          <div>
            <p className="font-medium">Summary</p>
            <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">
              {c.summary}
            </p>
          </div>
        ) : null}

        {c.skills.length > 0 ? (
          <div>
            <p className="font-medium">Skills</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {c.skills.map((skill) => (
                <Badge key={skill.id} variant="secondary">
                  {skill.name}
                </Badge>
              ))}
            </div>
          </div>
        ) : null}

        <div>
          <p className="font-medium">Verified CVs</p>
          {c.cvs.length === 0 ? (
            <p className="mt-1 text-xs text-muted-foreground">
              No verified CVs uploaded.
            </p>
          ) : (
            <div className="mt-2 space-y-2">
              {c.cvs.map((cv) => (
                <div
                  key={cv.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-2.5 text-xs"
                >
                  <div>
                    <p className="font-medium">
                      {cv.title} (v{cv.version_number})
                      {cv.is_default ? " · Default" : ""}
                    </p>
                    <p className="text-muted-foreground">
                      {cv.original_filename} ·{" "}
                      {Math.round(cv.size_bytes / 1024)} KB
                    </p>
                  </div>
                  {canViewCv ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={downloadMutation.isPending}
                      onClick={() => downloadMutation.mutate(cv.id)}
                    >
                      <DownloadIcon className="mr-1.5 size-3.5" />
                      Download
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>

        {c.experiences.length > 0 ? (
          <div>
            <p className="font-medium">Experience</p>
            <ul className="mt-2 space-y-2 text-xs">
              {c.experiences.map((exp) => (
                <li key={exp.id} className="rounded-md border p-2.5">
                  <p className="font-medium">
                    {exp.job_title} · {exp.company_name}
                  </p>
                  <p className="text-muted-foreground">
                    {exp.start_date} – {exp.is_current ? "Present" : exp.end_date}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function AdminCandidatesContent() {
  const { isAuthenticated } = useAuth();
  const [searchInput, setSearchInput] = useState("");
  const [skillInput, setSkillInput] = useState("");
  const [filters, setFilters] = useState<{ q?: string; skill?: string }>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const candidatesQuery = useQuery({
    queryKey: ["admin-candidates", filters],
    queryFn: () =>
      fetchAdminCandidates({
        page: 1,
        q: filters.q,
        skill: filters.skill,
      }),
    enabled: isAuthenticated,
    retry: false,
  });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader
        title="Consent-Filtered Talent Pool"
        description="Candidates who have explicitly opted into recruitment outreach."
      />
      <AdminNav />

      <form
        className="flex flex-wrap items-center gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters({
            q: searchInput.trim() || undefined,
            skill: skillInput.trim() || undefined,
          });
        }}
      >
        <div className="relative min-w-[220px] flex-1">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search name, headline, location..."
            className="pl-8"
          />
        </div>
        <Input
          value={skillInput}
          onChange={(e) => setSkillInput(e.target.value)}
          placeholder="Skill (e.g. python)"
          className="w-44"
        />
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      {selectedId ? (
        <CandidateDetailPanel
          candidateId={selectedId}
          onClose={() => setSelectedId(null)}
        />
      ) : null}

      {candidatesQuery.isLoading ? (
        <CardListSkeleton count={3} />
      ) : candidatesQuery.isError ? (
        <ErrorBanner
          message="Failed to load talent pool."
          onRetry={() => candidatesQuery.refetch()}
        />
      ) : (candidatesQuery.data?.items ?? []).length === 0 ? (
        <EmptyState
          icon={UsersIcon}
          title="No consented candidates found"
          description="Only candidates with active RECRUITMENT_OUTREACH consent appear here."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {candidatesQuery.data?.items.map((c) => (
            <button
              key={c.user_id}
              type="button"
              onClick={() => setSelectedId(c.user_id)}
              className={`flex w-full flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-4 text-left text-sm transition-colors hover:border-primary/60 ${
                selectedId === c.user_id ? "border-primary ring-1 ring-primary" : ""
              }`}
            >
              <div className="space-y-1">
                <p className="font-medium">
                  {c.full_name}{" "}
                  <span className="font-normal text-muted-foreground">
                    ({c.email})
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {c.headline ?? "No headline"}
                  {c.location ? ` · ${c.location}` : ""}
                  {c.years_of_experience !== null
                    ? ` · ${c.years_of_experience} yrs exp`
                    : ""}
                </p>
                {c.skills.length > 0 ? (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {c.skills.slice(0, 6).map((s) => (
                      <Badge key={s.id} variant="outline" className="text-[10px]">
                        {s.name}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>
              <StatusBadge
                label={c.is_open_to_work ? "Open to Work" : "Passive"}
                tone={c.is_open_to_work ? "success" : "neutral"}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminCandidatesPage() {
  return (
    <RequireAuth requireAdmin requirePermission="applications:read">
      <AdminCandidatesContent />
    </RequireAuth>
  );
}
