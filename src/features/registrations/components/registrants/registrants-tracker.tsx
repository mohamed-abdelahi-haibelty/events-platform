"use client";

import { useEffect } from "react";

/** Reports `registrants_viewed` once per visit of the list. Analytics loads after paint. */
export function RegistrantsTracker() {
  useEffect(() => {
    void import("@/lib/analytics/track").then(({ track }) => track("registrants_viewed", {}));
  }, []);
  return null;
}
