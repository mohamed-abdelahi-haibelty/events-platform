import { cn } from "@/lib/utils";
import type * as React from "react";

/** `bg-muted` placeholder; give it the radius of the element it replaces. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn("animate-pulse rounded-sm bg-muted", className)}
      {...props}
    />
  );
}

export { Skeleton };
