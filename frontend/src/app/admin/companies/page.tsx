"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2Icon,
  ExternalLinkIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { toast } from "sonner";
import { AdminNav } from "@/components/admin/admin-nav";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CardListSkeleton } from "@/components/ui/loading-skeleton";
import { PageHeader } from "@/components/ui/page-header";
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

function AdminCompaniesContent() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const [editing, setEditing] = useState<AdminCompany | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [location, setLocation] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [description, setDescription] = useState("");
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const companiesQuery = useQuery({
    queryKey: ["admin-companies"],
    queryFn: () => fetchAdminCompanies(),
    enabled: isAuthenticated,
    retry: false,
  });

  function openCreate() {
    setEditing(null);
    setName("");
    setIndustry("");
    setLocation("");
    setWebsiteUrl("");
    setDescription("");
    setShowForm(true);
  }

  function openEdit(company: AdminCompany) {
    setEditing(company);
    setName(company.name);
    setIndustry(company.industry ?? "");
    setLocation(company.location ?? "");
    setWebsiteUrl(company.website_url ?? "");
    setDescription(company.description ?? "");
    setShowForm(true);
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: name.trim(),
        industry: industry.trim() || null,
        location: location.trim() || null,
        website_url: websiteUrl.trim() || null,
        description: description.trim() || null,
      };
      if (editing) {
        return updateAdminCompany(editing.id, payload);
      }
      return createAdminCompany(payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-companies"] });
      setShowForm(false);
      toast.success(editing ? "Company updated" : "Company created");
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : "Failed to save company"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAdminCompany(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin-companies"] });
      toast.success("Company removed");
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError ? err.message : "Failed to delete company"
      ),
  });

  async function handleLogoUpload(companyId: string, file: File) {
    setUploadingId(companyId);
    try {
      const intent = await requestCompanyLogoUploadUrl(companyId, {
        filename: file.name,
        content_type: file.type,
        size_bytes: file.size,
      });
      const putResp = await fetch(intent.upload_url, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!putResp.ok) {
        throw new Error("Upload to storage failed");
      }
      await confirmCompanyLogoUpload(companyId, intent.file_id);
      await queryClient.invalidateQueries({ queryKey: ["admin-companies"] });
      toast.success("Company logo updated");
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Logo upload failed"
      );
    } finally {
      setUploadingId(null);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageHeader
          title="Manage Companies"
          description="Create and maintain hiring company profiles and public logos."
        />
        <Button onClick={openCreate}>
          <PlusIcon className="mr-1.5 size-4" aria-hidden="true" />
          New Company
        </Button>
      </div>
      <AdminNav />

      {showForm ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {editing ? `Edit ${editing.name}` : "Create Company"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-4 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                saveMutation.mutate();
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="company-name">Company Name *</Label>
                <Input
                  id="company-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="TechSphere Labs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="company-industry">Industry</Label>
                <Input
                  id="company-industry"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder="Software & AI"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="company-location">Location</Label>
                <Input
                  id="company-location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Kathmandu, Nepal"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="company-website">Website URL</Label>
                <Input
                  id="company-website"
                  type="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://techsphere.dev"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="company-desc">Description</Label>
                <textarea
                  id="company-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="Overview of the company, mission, and culture..."
                />
              </div>
              <div className="flex items-center gap-2 sm:col-span-2">
                <Button type="submit" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? "Saving..." : "Save Company"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowForm(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {companiesQuery.isLoading ? (
        <CardListSkeleton count={3} />
      ) : companiesQuery.isError ? (
        <ErrorBanner
          message="Failed to load companies."
          onRetry={() => companiesQuery.refetch()}
        />
      ) : (companiesQuery.data?.items ?? []).length === 0 ? (
        <EmptyState
          icon={Building2Icon}
          title="No companies created yet"
          description="Add a hiring company before creating job postings."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {companiesQuery.data?.items.map((company) => (
            <div
              key={company.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-4 text-sm"
            >
              <div className="flex items-center gap-3">
                {company.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={company.logo_url}
                    alt={`${company.name} logo`}
                    className="size-10 rounded-md border object-contain p-0.5"
                  />
                ) : (
                  <div className="flex size-10 items-center justify-center rounded-md border bg-muted">
                    <Building2Icon
                      className="size-5 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-medium">{company.name}</p>
                    <Link
                      href={`/companies/${company.slug}`}
                      className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                    >
                      Public page
                      <ExternalLinkIcon className="size-3" aria-hidden="true" />
                    </Link>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {[company.industry, company.location]
                      .filter(Boolean)
                      .join(" · ") || "No industry/location set"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium hover:bg-muted">
                  <UploadIcon className="size-3.5" aria-hidden="true" />
                  {uploadingId === company.id ? "Uploading..." : "Upload Logo"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    disabled={uploadingId === company.id}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void handleLogoUpload(company.id, file);
                        e.target.value = "";
                      }
                    }}
                  />
                </label>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openEdit(company)}
                >
                  <PencilIcon className="mr-1 size-3.5" aria-hidden="true" />
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(company.id)}
                >
                  <Trash2Icon className="size-3.5 text-destructive" aria-hidden="true" />
                  <span className="sr-only">Delete</span>
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminCompaniesPage() {
  return (
    <RequireAuth requireAdmin requirePermission="jobs:write">
      <AdminCompaniesContent />
    </RequireAuth>
  );
}
