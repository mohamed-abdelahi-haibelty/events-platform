"use client";

import dynamic from "next/dynamic";

/**
 * The toast region, mounted once in the root layout. Loaded after the page is
 * interactive so the toast library is not part of every page's first load.
 */
export const LazyToaster = dynamic(
  () => import("@/components/ui/sonner").then((module) => module.Toaster),
  { ssr: false },
);
