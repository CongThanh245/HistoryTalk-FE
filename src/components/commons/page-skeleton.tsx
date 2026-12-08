import { Skeleton } from "@/components/ui/skeleton";

/**
 * Shown by an area's loading.tsx while a page is prepared on the server. It sits inside the area's layout, so the
 * sidebar and header stay and only the content shows grey blocks, like the in-page skeletons.
 */
export function PageSkeleton({ padded = false }: { padded?: boolean }) {
  return (
    <div className={padded ? "space-y-6 p-4 sm:p-6 lg:p-8" : "space-y-6 py-6 lg:py-8"} role="status" aria-label="Đang tải">
      <div className="space-y-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-64" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
      </div>
    </div>
  );
}
