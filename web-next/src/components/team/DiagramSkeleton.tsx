import { Skeleton } from "@/components/ui/skeleton";

/** Arrivals, a few stages, Completions and the forecast: the diagram's usual count of steps. */
const STEPS = 5;

/**
 * The diagram's shape while it loads: a heading and a row of step cards (stacked on a
 * phone), so the page doesn't show one flat block and then jump to the real layout.
 */
export function DiagramSkeleton() {
  return (
    <div role="status" aria-label="Loading how work moves" className="flex flex-col gap-4">
      <Skeleton className="h-6 w-48" />
      <div className="flex flex-col gap-3 sm:flex-row">
        {Array.from({ length: STEPS }, (_, i) => (
          <Skeleton key={i} className="h-24 min-w-0 flex-1 sm:basis-40" />
        ))}
      </div>
    </div>
  );
}
