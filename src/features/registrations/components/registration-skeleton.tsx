import { Skeleton } from "@/components/ui/skeleton";

/** Stands for the registration screen: top row, event tile, shared details, button. */
export function RegistrationSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-gutter">
      <div className="flex items-center justify-between pt-3">
        <Skeleton className="size-11 rounded-sm" />
        <Skeleton className="h-5 w-24" />
      </div>
      <Skeleton className="h-21.5 rounded-lg" />
      <Skeleton tone="sky" className="h-56 rounded-lg" />
      <Skeleton tone="ink" className="h-13.5 rounded-full" />
    </div>
  );
}
