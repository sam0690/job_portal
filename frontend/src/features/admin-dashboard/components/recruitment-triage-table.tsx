"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { ArrowRightIcon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAdminApplicationsSuspense } from "@/features/admin-dashboard/hooks/use-admin-dashboard";
import {
  formatRelativeTime,
  getApplicationStatusMeta,
} from "@/features/shared/lib/status-semantics";
import { cn } from "@/lib/utils";
import type { AdminApplication } from "@/types/portal";

const STATUS_TABS = [
  { label: "All", value: "" },
  { label: "Unreviewed", value: "SUBMITTED" },
  { label: "Under Review", value: "UNDER_REVIEW" },
  { label: "Shortlisted", value: "SHORTLISTED" },
] as const;

interface RecruitmentTriageTableProps {
  onSelectApplication: (applicationId: string) => void;
}

export function RecruitmentTriageTable({
  onSelectApplication,
}: RecruitmentTriageTableProps) {
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [globalFilter, setGlobalFilter] = useState("");

  const appsQuery = useAdminApplicationsSuspense(statusFilter || undefined);
  const rows = appsQuery.data.items;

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
        header: "Role & Company",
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
        header: "Submitted",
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
    data: rows,
    columns,
    state: { globalFilter },
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: (row, _columnId, filterValue: string) => {
      const q = filterValue.trim().toLowerCase();
      if (!q) return true;
      return (
        row.original.candidate_name.toLowerCase().includes(q) ||
        row.original.candidate_email.toLowerCase().includes(q) ||
        row.original.job_title.toLowerCase().includes(q) ||
        row.original.company_name.toLowerCase().includes(q)
      );
    },
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <Card className="border-border bg-card">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Applicant Review Queue</CardTitle>
            <CardDescription>
              Click any applicant row to open the slide-over CV &amp; status drawer.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link href="/admin/applications">
              Full ATS View
              <ArrowRightIcon className="size-3.5" />
            </Link>
          </Button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.value || "ALL"}
                type="button"
                onClick={() => setStatusFilter(tab.value)}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                  statusFilter === tab.value
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <SearchIcon className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground" />
            <Input
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder="Filter candidate or role..."
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-0">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="py-8 text-center text-sm text-muted-foreground"
                >
                  No applications match the current filter.
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.slice(0, 8).map((row) => (
                <TableRow
                  key={row.id}
                  tabIndex={0}
                  onClick={() => onSelectApplication(row.original.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectApplication(row.original.id);
                    }
                  }}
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
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
