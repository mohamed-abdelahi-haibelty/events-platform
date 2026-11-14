import type * as React from "react";

import { cn } from "@/lib/utils";

import { MAIN_CONTENT_ID } from "./main-content-id";

/**
 * The page's `<main>` landmark: target of the skip link (focusable from it, without
 * a focus ring on the whole region), desktop content width 1216px with 32px side gutters.
 */
export function MainContent({ className, ...props }: React.ComponentProps<"main">) {
  return (
    <main
      id={MAIN_CONTENT_ID}
      tabIndex={-1}
      className={cn(
        "mx-auto flex w-full max-w-content flex-1 flex-col gap-gutter px-gutter outline-none md:gap-4 md:px-4 lg:px-8",
        className,
      )}
      {...props}
    />
  );
}
