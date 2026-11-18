"use client";

import { useEffect } from "react";

import type { MyEventsScope } from "../lib/my-events";

/** Reports `my_events_viewed` once per tab view. The analytics module loads after paint. */
export function MyEventsTracker({ tab }: { tab: MyEventsScope }) {
  useEffect(() => {
    void import("@/lib/analytics/track").then(({ track }) => track("my_events_viewed", { tab }));
  }, [tab]);
  return null;
}
