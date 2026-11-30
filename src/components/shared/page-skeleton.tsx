import { Card, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

/*
 * Instant placeholders shown while a page loads (route loading.tsx files).
 * They mirror each page's layout so nothing jumps when the content arrives.
 */

function Title({ actions = 0, filter = false }: { actions?: number; filter?: boolean }) {
  return (
    <div className="mb-5 space-y-4 sm:mb-8">
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-8 w-44 sm:h-9 sm:w-56" />
        {actions > 0 && (
          <div className="hidden gap-2 md:flex">
            {Array.from({ length: actions }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-32 rounded-lg" />
            ))}
          </div>
        )}
      </div>
      {filter && <Skeleton className="h-11 w-full rounded-lg sm:h-10 sm:w-[30rem]" />}
    </div>
  );
}

function StatCardSkeleton({ className }: { className?: string }) {
  return (
    <Card className={cn("p-3 xs:p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-2">
        <Skeleton className="h-3.5 w-2/3" />
        <Skeleton className="h-7 w-7 rounded-lg sm:h-9 sm:w-9 sm:rounded-xl" />
      </div>
      <Skeleton className="mt-3 h-6 w-3/4 sm:h-7" />
      <Skeleton className="mt-2.5 h-3 w-1/2" />
    </Card>
  );
}

function ChartSkeleton({ className, tall }: { className?: string; tall?: boolean }) {
  return (
    <Card className={cn("p-4 sm:p-5", className)}>
      <Skeleton className="h-4 w-40" />
      <Skeleton className="mt-2 h-3 w-56 max-w-full" />
      <Skeleton className={cn("mt-5 w-full rounded-xl", tall ? "h-72" : "h-56")} />
    </Card>
  );
}

function RowsSkeleton({ rows = 6, className }: { rows?: number; className?: string }) {
  return (
    <Card className={cn("overflow-hidden", className)}>
      <div className="border-b p-4">
        <Skeleton className="h-4 w-36" />
      </div>
      <div className="divide-y">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 p-4">
            <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-3.5 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
      </div>
    </Card>
  );
}

export type PageSkeletonKind = "dashboard" | "cash" | "list" | "cards" | "reports" | "form" | "builder";

export function PageSkeleton({ kind }: { kind: PageSkeletonKind }) {
  return (
    <div role="status" aria-live="polite" aria-label="Loading page" className="animate-in fade-in-0 duration-150">
      <span className="sr-only">Loading…</span>
      {kind === "dashboard" && (
        <>
          <Title actions={2} filter />
          <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
            <StatCardSkeleton className="col-span-2" />
            {Array.from({ length: 6 }).map((_, i) => (
              <StatCardSkeleton key={i} />
            ))}
          </div>
          <div className="mt-4 grid gap-4 sm:mt-5 sm:gap-5 lg:grid-cols-2 xl:grid-cols-3">
            <ChartSkeleton />
            <ChartSkeleton className="xl:col-span-2" />
          </div>
        </>
      )}
      {kind === "cash" && (
        <>
          <Title actions={1} />
          <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
            <StatCardSkeleton className="col-span-2" />
          </div>
          <RowsSkeleton rows={3} className="mt-5" />
        </>
      )}
      {kind === "list" && (
        <>
          <Title actions={2} filter />
          <RowsSkeleton rows={7} />
        </>
      )}
      {kind === "cards" && (
        <>
          <Title actions={2} />
          <Skeleton className="mb-5 h-[52px] w-full rounded-xl" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Card key={i} className="p-4 sm:p-5">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-10 w-10 rounded-xl" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="h-3 w-1/4" />
                  </div>
                </div>
                <Skeleton className="mt-4 h-3 w-3/4" />
                <Skeleton className="mt-5 h-6 w-1/3" />
                <Skeleton className="mt-3 h-1.5 w-full" />
              </Card>
            ))}
          </div>
        </>
      )}
      {kind === "reports" && (
        <>
          <Title actions={2} filter />
          <Skeleton className="mb-5 h-10 w-full max-w-md rounded-lg" />
          <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <StatCardSkeleton key={i} />
            ))}
          </div>
          <ChartSkeleton tall className="mt-5" />
        </>
      )}
      {kind === "form" && (
        <>
          <Title actions={1} />
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
            <Card className="space-y-4 p-5 lg:col-span-2">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </Card>
            {Array.from({ length: 2 }).map((_, i) => (
              <Card key={i} className="space-y-4 p-5">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-2/3" />
              </Card>
            ))}
          </div>
        </>
      )}
      {kind === "builder" && (
        <>
          <Title actions={1} />
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)_340px]">
            <RowsSkeleton rows={5} />
            <ChartSkeleton tall />
            <ChartSkeleton className="hidden xl:block" />
          </div>
        </>
      )}
    </div>
  );
}
