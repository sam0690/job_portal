"use client";

import { useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  DownloadIcon,
  FileTextIcon,
  LockIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdminShell } from "@/features/admin-dashboard/components/admin-shell";
import { TriageFilterBar } from "@/features/shared/components/triage-filter-bar";
import { WidgetBoundary } from "@/features/shared/components/widget-boundary";
import { formatRelativeTime } from "@/features/shared/lib/status-semantics";
import {
  fetchAdminCandidateDetail,
  fetchAdminCandidates,
  getAdminCandidateCvDownloadUrl,
} from "@/lib/admin-client";
import { ApiError } from "@/lib/api-client";
import type { AdminCandidateSummary } from "@/types/portal";

function CandidatesContent() {
  const { hasPermission } = useAuth();
  const canViewCv = hasPermission("candidates:view_cv");

  const [search, setSearch] = useState("");
  const [skillFilter, setSkillFilter] = useState("");
  const [openToWorkOnly, setOpenToWorkOnly] = useState(false);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(
    null
  );

  const candidatesQuery = useSuspenseQuery({
    queryKey: [
      "admin-candidates",
      1,
      search,
      skillFilter,
      openToWorkOnly ? "true" : "all",
    ],
    queryFn: () =>
      fetchAdminCandidates({
        page: 1,
        q: search.trim() || undefined,
        skill: skillFilter.trim() || undefined,
        is_open_to_work: openToWorkOnly ? true : undefined,
      }),
  });

  const detailQuery = useQuery({
    queryKey: ["admin-candidate-detail", selectedCandidateId],
    queryFn: () => fetchAdminCandidateDetail(selectedCandidateId!),
    enabled: Boolean(selectedCandidateId),
  });

  const downloadMutation = useMutation({
    mutationFn: ({
      candidateId,
      cvId,
    }: {
      candidateId: string;
      cvId: string;
    }) => getAdminCandidateCvDownloadUrl(candidateId, cvId),
    onSuccess: (res) => {
      window.open(res.download_url, "_blank", "noopener,noreferrer");
      toast.success(`Opening ${res.filename} (download audited)`);
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to get CV download URL"
      );
    },
  });

  const columns = useMemo<ColumnDef<AdminCandidateSummary>[]>(
    () => [
      {
        accessorKey: "full_name",
        header: "Candidate",
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-foreground">
              {row.original.full_name}
            </p>
            <p className="text-xs text-muted-foreground">
              {row.original.email}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "headline",
        header: "Headline & Location",
        cell: ({ row }) => (
          <div>
            <p className="line-clamp-1 text-xs font-medium text-foreground">
              {row.original.headline ?? "No headline"}
            </p>
            <p className="text-xs text-muted-foreground">
              {row.original.location ?? "Location unspecified"}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "profile_completeness",
        header: "Profile",
        cell: ({ row }) => (
          <div className="w-24 space-y-1">
            <span className="text-xs font-medium">
              {row.original.profile_completeness}%
            </span>
            <Progress
              value={row.original.profile_completeness}
              className="h-1.5"
            />
          </div>
        ),
      },
      {
        accessorKey: "consent_granted_at",
        header: "Outreach Consent",
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge
              label={
                row.original.consent_granted_at ? "Opted-In" : "Opted-Out"
              }
              tone={row.original.consent_granted_at ? "success" : "danger"}
            />
            {row.original.is_open_to_work ? (
              <StatusBadge label="Open to Work" tone="neutral" />
            ) : null}
          </div>
        ),
      },
    ],
    []
  );

  const table = useReactTable({
    data: candidatesQuery.data.items,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const detail = detailQuery.data;

  return (
    <div className="space-y-4">
      <TriageFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search candidate name or email..."
        rightSlot={
          <div className="flex flex-wrap items-center gap-3">
            <Input
              value={skillFilter}
              onChange={(e) => setSkillFilter(e.target.value)}
              placeholder="Filter skill..."
              className="h-8 w-36 text-xs"
            />
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <Switch
                checked={openToWorkOnly}
                onCheckedChange={setOpenToWorkOnly}
              />
              <span>Open to work</span>
            </label>
          </div>
        }
      />

      {candidatesQuery.data.items.length === 0 ? (
        <EmptyState
          icon={UsersIcon}
          title="No consented candidates found"
          description="Only candidates who have granted Recruitment Outreach Consent appear in the talent pool."
        />
      ) : (
        <Card className="border-border bg-card">
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id}>
                    {hg.headers.map((h) => (
                      <TableHead key={h.id}>
                        {h.isPlaceholder
                          ? null
                          : flexRender(
                              h.column.columnDef.header,
                              h.getContext()
                            )}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    onClick={() => setSelectedCandidateId(row.original.user_id)}
                    className="cursor-pointer"
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Slide-over Candidate Detail Drawer */}
      <Sheet
        open={Boolean(selectedCandidateId)}
        onOpenChange={(open) => {
          if (!open) setSelectedCandidateId(null);
        }}
      >
        <SheetContent side="right" className="flex flex-col gap-0 p-0 sm:max-w-xl">
          <SheetHeader className="border-b border-border px-6 py-4">
            <SheetTitle>
              {detail ? detail.full_name : "Candidate Profile"}
            </SheetTitle>
            <SheetDescription>
              {detail
                ? `${detail.email} · ${detail.headline ?? "Candidate"}`
                : "Loading candidate profile..."}
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 space-y-5 overflow-y-auto p-6">
            {detailQuery.isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-28 w-full" />
              </div>
            ) : detail ? (
              <>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-700/20 bg-emerald-50/50 p-3 text-xs dark:border-emerald-800/50 dark:bg-emerald-950/20">
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-900 dark:text-emerald-200">
                    <ShieldCheckIcon className="size-4" />
                    Recruitment Outreach Consent Granted
                  </span>
                  <span className="text-muted-foreground">
                    {formatRelativeTime(detail.consent_granted_at)}
                  </span>
                </div>

                {detail.summary ? (
                  <div className="space-y-1">
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      Summary
                    </p>
                    <p className="text-sm leading-relaxed text-foreground">
                      {detail.summary}
                    </p>
                  </div>
                ) : null}

                {detail.skills.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      Skills
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {detail.skills.map((s) => (
                        <Badge key={s.id} variant="secondary">
                          {s.name}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="space-y-2">
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Verified CVs ({detail.cvs.length})
                  </p>
                  {!canViewCv ? (
                    <div className="flex items-center gap-2 rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
                      <LockIcon className="size-4" />
                      <span>
                        Requires <code>candidates:view_cv</code> permission to
                        access private CV downloads.
                      </span>
                    </div>
                  ) : detail.cvs.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No verified CVs uploaded.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {detail.cvs.map((cv) => (
                        <div
                          key={cv.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <FileTextIcon className="size-4 text-primary" />
                            <div>
                              <p className="font-medium text-foreground">
                                {cv.title} (v{cv.version_number})
                              </p>
                              <p className="text-muted-foreground">
                                {cv.original_filename}
                              </p>
                            </div>
                          </div>
                          <Button
                            size="xs"
                            variant="outline"
                            disabled={downloadMutation.isPending}
                            onClick={() =>
                              downloadMutation.mutate({
                                candidateId: detail.user_id,
                                cvId: cv.id,
                              })
                            }
                          >
                            <DownloadIcon className="size-3" />
                            Audited PDF
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

export function AdminCandidatesView() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;

  return (
    <AdminShell
      title="Talent Pool"
      description="Searchable directory of candidates who have opted into recruitment outreach."
    >
      <WidgetBoundary
        fallback={<Skeleton className="h-80 w-full rounded-xl" />}
        errorTitle="Unable to load talent pool"
      >
        <CandidatesContent />
      </WidgetBoundary>
    </AdminShell>
  );
}
