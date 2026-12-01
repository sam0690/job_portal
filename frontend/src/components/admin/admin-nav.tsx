"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";
import { cn } from "@/lib/utils";

export function AdminNav() {
  const pathname = usePathname();
  const { isSuperAdmin, hasPermission } = useAuth();

  const items = [
    { href: "/admin", label: "Overview", visible: true },
    {
      href: "/admin/companies",
      label: "Companies",
      visible: hasPermission("jobs:write"),
    },
    {
      href: "/admin/jobs",
      label: "Jobs",
      visible: hasPermission("jobs:write"),
    },
    {
      href: "/admin/applications",
      label: "Applications",
      visible: hasPermission("applications:read"),
    },
    {
      href: "/admin/candidates",
      label: "Talent Pool",
      visible: hasPermission("applications:read"),
    },
    {
      href: "/admin/courses",
      label: "Courses",
      visible: hasPermission("courses:write"),
    },
    {
      href: "/admin/orders",
      label: "Orders",
      visible: hasPermission("orders:manage"),
    },
    {
      href: "/admin/staff",
      label: "Staff & RBAC",
      visible: isSuperAdmin,
    },
    {
      href: "/admin/audit-logs",
      label: "Audit Logs",
      visible: hasPermission("audit:read"),
    },
  ].filter((item) => item.visible);

  return (
    <nav
      aria-label="Admin navigation"
      className="flex flex-wrap items-center gap-1.5 border-b pb-3"
    >
      {items.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
