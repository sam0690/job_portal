"use client";

import { useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import {
  Building2Icon,
  ExternalLinkIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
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
import {
  confirmCompanyLogoUpload,
  createAdminCompany,
  deleteAdminCompany,
  fetchAdminCompanies,
  requestCompanyLogoUploadUrl,
  updateAdminCompany,
} from "@/lib/admin-client";
import { ApiError } from "@/lib/api-client";
import type { AdminCompany } from "@/types/portal";

function CompaniesContent() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<AdminCompany | null>(null);

  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [location, setLocation] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [description, setDescription] = useState("");
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const companiesQuery = useSuspenseQuery({
    queryKey: ["admin-companies"],
    queryFn: () => fetchAdminCompanies(),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        industry: industry.trim() || null,
        location: location.trim() || null,
        website_url: websiteUrl.trim() || null,
        description: description.trim() || null,
      };
      return editing
        ? updateAdminCompany(editing.id, payload)
        : createAdminCompany(payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-companies"] });
      setDrawerOpen(false);
      setEditing(null);
      toast.success(editing ? "Company updated" : "Company created");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to save company"
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAdminCompany(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-companies"] });
      toast.success("Company deleted");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to delete company"
      );
    },
  });

  function openCreate() {
    setEditing(null);
    setName("");
    setIndustry("");
    setLocation("");
    setWebsiteUrl("");
    setDescription("");
    setDrawerOpen(true);
  }

  function openEdit(company: AdminCompany) {
    setEditing(company);
    setName(company.name);
    setIndustry(company.industry ?? "");
    setLocation(company.location ?? "");
    setWebsiteUrl(company.website_url ?? "");
    setDescription(company.description ?? "");
    setDrawerOpen(true);
  }

  async function handleLogoUpload(companyId: string, file: File) {
    setUploadingLogo(true);
    try {
      const intent = await requestCompanyLogoUploadUrl(companyId, {
        filename: file.name,
        content_type: file.type || "image/png",
        size_bytes: file.size,
      });
      await fetch(intent.upload_url, {
        method: "PUT",
        headers: { "Content-Type": file.type || "image/png" },
        body: file,
      });
      const updated = await confirmCompanyLogoUpload(companyId, intent.file_id);
      setEditing(updated);
      void queryClient.invalidateQueries({ queryKey: ["admin-companies"] });
      toast.success("Company logo uploaded");
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Logo upload failed"
      );
    } finally {
      setUploadingLogo(false);
    }
  }

  const columns = useMemo<ColumnDef<AdminCompany>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Company",
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5">
            {row.original.logo_url ? (
              <img
                src={row.original.logo_url}
                alt={row.original.name}
                className="size-8 rounded-md border border-border object-cover"
              />
            ) : (
              <div className="flex size-8 items-center justify-center rounded-md border border-border bg-surface text-primary">
                <Building2Icon className="size-4" />
              </div>
            )}
            <div>
              <p className="font-medium text-foreground">{row.original.name}</p>
              <p className="font-mono text-[11px] text-muted-foreground">
                /{row.original.slug}
              </p>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "industry",
        header: "Industry",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.industry ?? "—"}
          </span>
        ),
      },
      {
        accessorKey: "location",
        header: "Location",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.location ?? "—"}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1.5">
            {row.original.website_url ? (
              <Button variant="ghost" size="icon-sm" asChild>
                <a
                  href={row.original.website_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open website"
                >
                  <ExternalLinkIcon className="size-3.5" />
                </a>
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="xs"
              onClick={() => openEdit(row.original)}
            >
              <PencilIcon className="size-3" />
              Edit
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete ${row.original.name}`}
              onClick={() => deleteMutation.mutate(row.original.id)}
            >
              <Trash2Icon className="size-3.5 text-muted-foreground hover:text-rose-600" />
            </Button>
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const table = useReactTable({
    data: companiesQuery.data.items,
    columns,
    state: { globalFilter: search },
    onGlobalFilterChange: setSearch,
    globalFilterFn: (row, _col, val: string) => {
      const q = val.trim().toLowerCase();
      if (!q) return true;
      return (
        row.original.name.toLowerCase().includes(q) ||
        (row.original.industry ?? "").toLowerCase().includes(q) ||
        (row.original.location ?? "").toLowerCase().includes(q)
      );
    },
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div className="space-y-4">
      <TriageFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search company, industry, or location..."
        rightSlot={
          <Button size="sm" onClick={openCreate}>
            <PlusIcon className="size-3.5" />
            Add Company
          </Button>
        }
      />

      {table.getRowModel().rows.length === 0 ? (
        <EmptyState
          icon={Building2Icon}
          title="No companies found"
          description="Create an employer profile before publishing job listings."
          action={
            <Button size="sm" onClick={openCreate}>
              <PlusIcon className="size-3.5" />
              Add Company
            </Button>
          }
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
                  <TableRow key={row.id}>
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

      {/* Slide-over Company Editor */}
      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="right" className="flex flex-col gap-0 p-0 sm:max-w-lg">
          <SheetHeader className="border-b border-border px-6 py-4">
            <SheetTitle>
              {editing ? `Edit ${editing.name}` : "Add Company"}
            </SheetTitle>
            <SheetDescription>
              Employer profile displayed on public job listings.
            </SheetDescription>
          </SheetHeader>

          <form
            id="company-editor-form"
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
            className="flex-1 space-y-4 overflow-y-auto p-6"
          >
            <div className="space-y-1.5">
              <Label htmlFor="c-name">Company Name *</Label>
              <Input
                id="c-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="c-industry">Industry</Label>
                <Input
                  id="c-industry"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-location">Location</Label>
                <Input
                  id="c-location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="c-website">Website URL</Label>
              <Input
                id="c-website"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://..."
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="c-desc">Description</Label>
              <textarea
                id="c-desc"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              />
            </div>

            {editing ? (
              <div className="space-y-2 rounded-lg border border-border bg-surface/40 p-3">
                <Label htmlFor="c-logo">Company Logo (B2 Upload)</Label>
                <div className="flex items-center gap-3">
                  <Input
                    id="c-logo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={uploadingLogo}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleLogoUpload(editing.id, f);
                    }}
                  />
                  {uploadingLogo ? (
                    <UploadIcon className="size-4 animate-pulse text-primary" />
                  ) : null}
                </div>
              </div>
            ) : null}
          </form>

          <SheetFooter className="flex-row justify-end gap-2 border-t border-border px-6 py-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDrawerOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="company-editor-form"
              size="sm"
              disabled={!name.trim() || saveMutation.isPending}
            >
              {editing ? "Save Changes" : "Create Company"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}

export function AdminCompaniesView() {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return null;

  return (
    <AdminShell
      title="Companies"
      description="Manage employer profiles, logos, and public company pages."
    >
      <WidgetBoundary
        fallback={<Skeleton className="h-72 w-full rounded-xl" />}
        errorTitle="Unable to load companies"
      >
        <CompaniesContent />
      </WidgetBoundary>
    </AdminShell>
  );
}
