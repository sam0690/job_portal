import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function NextBestActionSkeleton() {
  return (
    <Card className="border-border bg-card">
      <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Skeleton className="size-9 rounded-lg" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-3.5 w-72" />
          </div>
        </div>
        <Skeleton className="h-8 w-36 rounded-lg" />
      </CardContent>
    </Card>
  );
}

export function KpiStripSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} className="border-border bg-card">
          <CardContent className="space-y-2 py-4">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-7 w-12" />
            <Skeleton className="h-3 w-32" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function ApplicationPipelineSkeleton() {
  return (
    <Card className="border-border bg-card">
      <CardHeader className="pb-3">
        <Skeleton className="h-5 w-44" />
        <Skeleton className="h-3.5 w-64" />
      </CardHeader>
      <CardContent className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="space-y-2.5 rounded-lg border border-border p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-5 w-20 rounded-md" />
            </div>
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-52" />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function ContinueLearningSkeleton() {
  return (
    <Card className="border-border bg-card">
      <CardHeader className="pb-3">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-3.5 w-56" />
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <div
            key={i}
            className="space-y-2.5 rounded-lg border border-border p-3.5"
          >
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-2 w-full rounded-full" />
            <Skeleton className="h-7 w-28 rounded-lg" />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function UtilityCardSkeleton() {
  return (
    <Card className="border-border bg-card">
      <CardHeader className="pb-2">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-3.5 w-48" />
      </CardHeader>
      <CardContent className="space-y-3">
        <Skeleton className="h-14 w-full rounded-lg" />
        <div className="flex gap-2">
          <Skeleton className="h-8 flex-1 rounded-lg" />
          <Skeleton className="h-8 flex-1 rounded-lg" />
        </div>
      </CardContent>
    </Card>
  );
}
