"use client";

import { useEffect } from "react";

/** Reports `report_viewed` once per visit of the report. Analytics loads after paint. */
export function ReportTracker() {
  useEffect(() => {
    void import("@/lib/analytics/track").then(({ track }) => track("report_viewed", {}));
  }, []);
  return null;
}
