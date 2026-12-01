"use client";

import { useQuery } from "@tanstack/react-query";
import { RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";

interface ReadinessPayload {
  status: "ready" | "degraded";
  checks: {
    database: "ok" | "error";
    redis: "ok" | "error";
  };
}

export function HealthStatus() {
  const { data, isPending, isError, refetch, isFetching } = useQuery({
    queryKey: ["health", "ready"],
    queryFn: () => apiFetch<ReadinessPayload>("/health/ready"),
  });

  const handleRefresh = async () => {
    const result = await refetch();
    if (result.isSuccess && result.data.status === "ready") {
      toast.success("Backend services ready (PostgreSQL + Redis)");
    } else {
      toast.error("Backend readiness check failed");
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {isPending ? (
          <Badge variant="secondary">Checking API...</Badge>
        ) : isError || data?.status !== "ready" ? (
          <Badge variant="destructive">API Offline / Degraded</Badge>
        ) : (
          <>
            <Badge variant="default">API Ready</Badge>
            <Badge variant="outline">PostgreSQL: {data.checks.database}</Badge>
            <Badge variant="outline">Redis: {data.checks.redis}</Badge>
          </>
        )}
      </div>

      <Button
        variant="outline"
        size="sm"
        onClick={handleRefresh}
        disabled={isFetching}
      >
        <RefreshCwIcon
          data-icon="inline-start"
          className={isFetching ? "animate-spin" : undefined}
        />
        Re-check
      </Button>
    </div>
  );
}
