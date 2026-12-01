"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/profile", label: "Profile" },
  { href: "/dashboard/cvs", label: "CVs & Resumes" },
  { href: "/dashboard/saved-jobs", label: "Saved Jobs" },
  { href: "/dashboard/applications", label: "Applications" },
  { href: "/dashboard/courses", label: "My Courses" },
  { href: "/dashboard/orders", label: "Orders" },
  { href: "/dashboard/privacy", label: "Privacy & Data" },
] as const;

export function DashboardNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Candidate dashboard"
      className="flex flex-wrap items-center gap-1 border-b border-border"
    >
      {NAV_ITEMS.map((item) => {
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
