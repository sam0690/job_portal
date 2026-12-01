"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface RequireAuthProps {
  children: ReactNode;
  requireAdmin?: boolean;
  requireSuperAdmin?: boolean;
  requirePermission?: string;
}

export function RequireAuth({
  children,
  requireAdmin = false,
  requireSuperAdmin = false,
  requirePermission,
}: RequireAuthProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isLoading, isAdmin, isSuperAdmin, hasPermission } = useAuth();

  useEffect(() => {
    if (!isLoading && !user) {
      const nextParam = encodeURIComponent(pathname || "/");
      router.replace(`/login?next=${nextParam}`);
    }
  }, [isLoading, user, pathname, router]);

  if (isLoading || !user) {
    return (
      <div className="mx-auto flex w-full max-w-6xl items-center justify-center px-4 py-16 text-sm text-muted-foreground sm:px-6">
        Checking session...
      </div>
    );
  }

  const forbidden =
    (requireSuperAdmin && !isSuperAdmin) ||
    (requireAdmin && !isAdmin) ||
    (requirePermission !== undefined && !hasPermission(requirePermission));

  if (forbidden) {
    return (
      <div className="mx-auto flex w-full max-w-6xl items-center justify-center px-4 py-16 sm:px-6">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Access Denied</CardTitle>
            <CardDescription>
              You do not have permission to view this page.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href={isAdmin ? "/admin" : "/dashboard"}>Return home</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
