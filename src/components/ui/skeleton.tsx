import { cn } from "@/lib/utils";
import type * as React from "react";

/** Match the shape and tone of the content being loaded. */
type SkeletonProps = React.ComponentProps<"div"> & {
  tone?: "card" | "ink" | "lime" | "peach" | "sky";
};

function Skeleton({ className, tone = "card", ...props }: SkeletonProps) {
  return (
    <div
      {...props}
      data-slot="skeleton"
      data-tone={tone}
      aria-hidden="true"
      className={cn("skeleton rounded-sm", className)}
    />
  );
}

export { Skeleton };
