"use client";

import { useEffect, useTransition } from "react";

import { useRouter } from "@/lib/i18n/navigation";

/**
 * Keeps a server-rendered page current without websockets: it refreshes when the tab
 * regains focus and, while `live`, every `intervalMs` as long as the tab is visible.
 * Returns whether a refresh is under way and a function to refresh on demand.
 */
export function useLiveRefresh(live: boolean, intervalMs: number) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const refresh = () => startTransition(() => router.refresh());
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    const timer = live
      ? window.setInterval(() => {
          if (document.visibilityState === "visible") refresh();
        }, intervalMs)
      : undefined;
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [live, intervalMs, router]);

  return { pending, refresh: () => startTransition(() => router.refresh()) };
}
