"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  BriefcaseIcon,
  ClipboardListIcon,
  GraduationCapIcon,
  ReceiptIcon,
  ScrollTextIcon,
  UserIcon,
  UsersIcon,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  fetchAdminApplications,
  fetchAdminJobs,
  fetchAdminOrders,
} from "@/lib/admin-client";

interface AdminCommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectApplication?: (applicationId: string) => void;
}

export function AdminCommandPalette({
  open,
  onOpenChange,
  onSelectApplication,
}: AdminCommandPaletteProps) {
  const router = useRouter();
  const { hasPermission, isSuperAdmin } = useAuth();
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");

  const canWriteJobs = hasPermission("jobs:write");
  const canReadApps = hasPermission("applications:read");
  const canWriteCourses = hasPermission("courses:write");
  const canManageOrders = hasPermission("orders:manage");
  const canReadAudit = hasPermission("audit:read");

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(query.trim());
    }, 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  const searchEnabled = open && debounced.length >= 2;

  const jobsSearch = useQuery({
    queryKey: ["cmdk-admin-jobs", debounced],
    queryFn: () => fetchAdminJobs(1),
    enabled: searchEnabled && canWriteJobs,
    staleTime: 30_000,
  });

  const appsSearch = useQuery({
    queryKey: ["cmdk-admin-apps", debounced],
    queryFn: () => fetchAdminApplications({ page: 1, q: debounced }),
    enabled: searchEnabled && canReadApps,
    staleTime: 30_000,
  });

  const ordersSearch = useQuery({
    queryKey: ["cmdk-admin-orders", debounced],
    queryFn: () => fetchAdminOrders({ page: 1, q: debounced }),
    enabled: searchEnabled && canManageOrders,
    staleTime: 30_000,
  });

  const matchedJobs = (jobsSearch.data?.items ?? [])
    .filter((job) => {
      const q = debounced.toLowerCase();
      return (
        job.slug.toLowerCase().includes(q) ||
        job.title.toLowerCase().includes(q)
      );
    })
    .slice(0, 5);

  const matchedApps = (appsSearch.data?.items ?? []).slice(0, 5);
  const matchedOrders = (ordersSearch.data?.items ?? []).slice(0, 5);

  function navigate(href: string) {
    onOpenChange(false);
    router.push(href);
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput
        placeholder="Jump to job slug, candidate email, order ref, or page..."
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>
          {debounced.length < 2
            ? "Type at least 2 characters to search jobs, emails, or orders."
            : "No matching records found."}
        </CommandEmpty>

        {matchedJobs.length > 0 ? (
          <CommandGroup heading="Jobs (Slug / Title)">
            {matchedJobs.map((job) => (
              <CommandItem
                key={job.id}
                value={`job-${job.slug}`}
                onSelect={() => navigate(`/jobs/${job.slug}`)}
              >
                <BriefcaseIcon className="text-muted-foreground" />
                <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                  <span className="truncate font-medium">{job.title}</span>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">
                    /{job.slug}
                  </span>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {matchedApps.length > 0 ? (
          <CommandGroup heading="Candidate Applications">
            {matchedApps.map((app) => (
              <CommandItem
                key={app.id}
                value={`app-${app.candidate_email}-${app.id}`}
                onSelect={() => {
                  onOpenChange(false);
                  if (onSelectApplication) {
                    onSelectApplication(app.id);
                  } else {
                    navigate("/admin/applications");
                  }
                }}
              >
                <UserIcon className="text-muted-foreground" />
                <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{app.candidate_name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {app.candidate_email} · {app.job_title}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {app.status}
                  </span>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {matchedOrders.length > 0 ? (
          <CommandGroup heading="Orders & Payment References">
            {matchedOrders.map((order) => (
              <CommandItem
                key={order.id}
                value={`order-${order.order_number}`}
                onSelect={() => navigate("/admin/orders")}
              >
                <ReceiptIcon className="text-muted-foreground" />
                <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs font-medium">
                      {order.order_number}
                      {order.manual_reference
                        ? ` · ${order.manual_reference}`
                        : ""}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {order.course_title} · NPR{" "}
                      {Number(order.amount_npr).toLocaleString()}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {order.status}
                  </span>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        <CommandSeparator />

        <CommandGroup heading="Quick Navigation">
          {canReadApps ? (
            <CommandItem
              value="nav-applications"
              onSelect={() => navigate("/admin/applications")}
            >
              <ClipboardListIcon className="text-muted-foreground" />
              <span>Applicant Pipeline</span>
            </CommandItem>
          ) : null}
          {canWriteJobs ? (
            <CommandItem
              value="nav-jobs"
              onSelect={() => navigate("/admin/jobs")}
            >
              <BriefcaseIcon className="text-muted-foreground" />
              <span>Manage Jobs</span>
            </CommandItem>
          ) : null}
          {canWriteCourses ? (
            <CommandItem
              value="nav-courses"
              onSelect={() => navigate("/admin/courses")}
            >
              <GraduationCapIcon className="text-muted-foreground" />
              <span>Manage Courses</span>
            </CommandItem>
          ) : null}
          {canManageOrders ? (
            <CommandItem
              value="nav-orders"
              onSelect={() => navigate("/admin/orders")}
            >
              <ReceiptIcon className="text-muted-foreground" />
              <span>Orders &amp; Payments</span>
            </CommandItem>
          ) : null}
          {isSuperAdmin ? (
            <CommandItem
              value="nav-staff"
              onSelect={() => navigate("/admin/staff")}
            >
              <UsersIcon className="text-muted-foreground" />
              <span>Staff &amp; RBAC</span>
            </CommandItem>
          ) : null}
          {canReadAudit ? (
            <CommandItem
              value="nav-audit"
              onSelect={() => navigate("/admin/audit-logs")}
            >
              <ScrollTextIcon className="text-muted-foreground" />
              <span>Audit Logs</span>
            </CommandItem>
          ) : null}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
