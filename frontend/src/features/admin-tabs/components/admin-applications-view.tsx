"use client";

import { useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { ClipboardListIcon } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdminShell } from "@/features/admin-dashboard/components/admin-shell";
import { ApplicantReviewDrawer } from "@/features/admin-dashboard/components/applicant-review-drawer";
import { TriageFilterBar } from "@/features/shared/components/triage-filter-bar";
import { WidgetBoundary } from "@/features/shared/components/widget-boundary";
import {
  formatRelativeTime,
  getApplicationStatusMeta,
} from "@/features/shared/lib/status-semantics";
import {
  fetchAdminApplications,
  fetchAdminJobs,
} from "@/lib/admin-client";
import type { AdminApplication } from "@/types/portal";

const STATUS_PILLS = [
  { label: "All", value: "" },
  { label: "Submitted", value: "SUBMITTED" },
  { label: "Under Review", value: "UNDER_REVIEW" },
  { label: "Shortlisted", value: "SHORTLISTED" },
  { label: "Interview", value: "INTERVIEW" },
  { label: "Hired", value: "HIRED" },
  { label: "Rejected", value: "REJECTED" },
];

function ApplicationsContent({
  selectedAppId,
  onSelectApplication,
}: {
  selectedAppId: string | null;
  onSelectApplication: (id: string) => void;
}) {
  const { hasPermission } = useAuth();
  const [statusFilter, setStatusFilter] = useState("");
  const [jobFilter, setJobFilter] = useState("");
  const [search, setSearch] = useState("");

  const appsQuery = useSuspenseQuery({
    queryKey: ["admin-applications", 1, jobFilter, statusFilter, search],
    queryFn: () =>
      fetchAdminApplications({
        page: 1,
        job_id: jobFilter || undefined,
        status: statusFilter || undefined,
        q: search.trim() || undefined,
      }),
  });

  const jobsQuery = useQuery({
    queryKey: ["admin-jobs", "filter-dropdown"],
    queryFn: () => fetchAdminJobs(1),
    enabled: hasPermission("jobs:write"),
  });

  const columns = useMemo<ColumnDef<AdminApplication>[]>(
    () => [
      {
        accessorKey: "candidate_name",
        header: "Candidate",
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-foreground">
              {row.original.candidate_name}
            </p>
            <p className="text-xs text-muted-foreground">
              {row.original.candidate_email}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "job_title",
        header: "Job & Company",
        cell: ({ row }) => (
          <div>
            <p className="font-medium text-foreground">
              {row.original.job_title}
            </p>
            <p className="text-xs text-muted-foreground">
              {row.original.company_name}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "cv_title",
        header: "CV",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.cv_is_deleted ? "Deleted" : row.original.cv_title}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => {
          const meta = getApplicationStatusMeta(row.original.status);
          return <StatusBadge label={meta.label} tone={meta.tone} />;
        },
      },
      {
        accessorKey: "created_at",
        header: "Applied",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {formatRelativeTime(row.original.created_at)}
          </span>
        ),
      },
    ],
    []
  );

  const table = useReactTable({
    data: appsQuery.data.items,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div className="space-y-4">
      <TriageFilterBar
        pills={STATUS_PILLS}
        activeValue={statusFilter}
        onPillChange={setStatusFilter}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search candidate name or email..."
        rightSlot={
          (jobsQuery.data?.items ?? []).length > 0 ? (
            <select
              aria-label="Filter by job"
              value={jobFilter}
              onChange={(e) => setJobFilter(e.target.value)}
              className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs"
            >
              <option value="">All Jobs</option>
              {(jobsQuery.data?.items ?? []).map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </select>
          ) : null
        }
      />

      {appsQuery.data.items.length === 0 ? (
        <EmptyState
          icon={ClipboardListIcon}
          title="No applications found"
          description="No candidate submissions match the current filters."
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
                    data-state={
                      selectedAppId === row.original.id ? "selected" : undefined
                    }
                    onClick={() => onSelectApplication(row.original.id)}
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
    </div>
  );
}

export function AdminApplicationsView() {
  const { isAuthenticated } = useAuth();
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);

  if (!isAuthenticated) return null;

  return (
    <AdminShell
      title="Applicant Pipeline"
      description="Filter submissions, review audited PDF CVs, and move candidates through hiring stages."
      onSelectApplication={(id) => setSelectedAppId(id)}
    >
      <WidgetBoundary
        fallback={<Skeleton className="h-80 w-full rounded-xl" />}
        errorTitle="Unable to load applicant pipeline"
      >
        <ApplicationsContent
          selectedAppId={selectedAppId}
          onSelectApplication={(id) => setSelectedAppId(id)}
        />
      </WidgetBoundary>

      <ApplicantReviewDrawer
        applicationId={selectedAppId}
        onOpenChange={(open) => {
          if (!open) setSelectedAppId(null);
        }}
      />
    </AdminShell>
  );
}
