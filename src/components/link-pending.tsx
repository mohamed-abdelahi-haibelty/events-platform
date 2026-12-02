"use client";

import { useEffect } from "react";

import { useLinkStatus } from "@/lib/i18n/navigation";

/** Marks the element with `id` busy (`aria-busy`) while `pending`; styles dim it. */
export function useBusyRegion(id: string | undefined, pending: boolean) {
  useEffect(() => {
    const region = id ? document.getElementById(id) : null;
    if (!region || !pending) return;
    region.setAttribute("aria-busy", "true");
    return () => region.removeAttribute("aria-busy");
  }, [id, pending]);
}

/**
 * Feedback while the enclosing `Link`'s page loads, for routes that render on the server
 * at request time and have no route loading state: a spinner in place, and optionally
 * the region it updates (`busyRegion`, an element id) marked busy so it dims.
 * Render it inside a `Link`; it shows nothing when the destination was prefetched.
 */
export function LinkPending({ busyRegion }: { busyRegion?: string }) {
  const { pending } = useLinkStatus();
  useBusyRegion(busyRegion, pending);
  return pending ? <Spinner /> : null;
}

/** A small spinner that follows the text colour; still under reduced motion. */
export function Spinner() {
  return (
    <span
      aria-hidden
      data-slot="spinner"
      className="inline-block size-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-e-transparent motion-reduce:animate-none"
    />
  );
}
