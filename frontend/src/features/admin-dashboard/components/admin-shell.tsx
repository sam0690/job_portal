"use client";

import { useState, type ReactNode } from "react";
import { SearchIcon } from "lucide-react";
import { AdminNav } from "@/components/admin/admin-nav";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { AdminCommandPalette } from "@/features/admin-dashboard/components/admin-command-palette";

interface AdminShellProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  onSelectApplication?: (applicationId: string) => void;
  children: ReactNode;
}

export function AdminShell({
  title,
  description,
  actions,
  onSelectApplication,
  children,
}: AdminShellProps) {
  const { user } = useAuth();
  const [commandOpen, setCommandOpen] = useState(false);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
      <PageHeader
        title={title}
        description={description}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {actions}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCommandOpen(true)}
              className="gap-2 text-muted-foreground"
            >
              <SearchIcon className="size-3.5" />
              <span className="hidden sm:inline">Quick Jump</span>
              <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                ⌘K
              </kbd>
            </Button>
            {user ? <Badge variant="secondary">{user.role}</Badge> : null}
          </div>
        }
      />

      <AdminNav />

      <AdminCommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        onSelectApplication={onSelectApplication}
      />

      {children}
    </div>
  );
}
