"use client";

import { Suspense, useEffect, useState, type ComponentType } from "react";

import { allowsAnalytics } from "@/lib/analytics/consent";
import { afterInteractive } from "@/lib/observability/after-interactive";

/** Only this small loader participates in prerendering and the initial client bundle. */
export function LazyAnalytics() {
  const [Runtime, setRuntime] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (
      !allowsAnalytics() ||
      !["preview", "production"].includes(process.env.NEXT_PUBLIC_APP_ENV ?? "") ||
      !process.env.NEXT_PUBLIC_POSTHOG_KEY ||
      !process.env.NEXT_PUBLIC_POSTHOG_HOST
    )
      return;
    let active = true;
    const cancel = afterInteractive(() => {
      void import("./analytics-runtime")
        .then(({ default: Component }) => {
          if (active) setRuntime(() => Component);
        })
        .catch(() => {
          console.warn("analytics_unavailable");
        });
    });
    return () => {
      active = false;
      cancel();
    };
  }, []);
  return Runtime ? (
    <Suspense fallback={null}>
      <Runtime />
    </Suspense>
  ) : null;
}
