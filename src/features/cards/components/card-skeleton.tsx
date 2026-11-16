import { Skeleton } from "@/components/ui/skeleton";

/** Stands for the card page: top row, title, the A6 card (lime top, white stub), actions. */
export function CardSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-gutter">
      <div className="flex items-center justify-between pt-3">
        <Skeleton className="size-11 rounded-sm" />
        <Skeleton className="h-5 w-24" />
      </div>
      <Skeleton className="h-8 w-40" />
      <div className="overflow-hidden rounded-xl">
        <Skeleton tone="lime" className="aspect-105/96 rounded-none" />
        <Skeleton tone="card" className="aspect-105/52 rounded-none" />
      </div>
      <Skeleton tone="ink" className="h-13.5 rounded-full" />
    </div>
  );
}
