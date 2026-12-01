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
      className="flex flex-wrap items-center gap-1 border-b border-border"
    >
      {items.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
              active
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
