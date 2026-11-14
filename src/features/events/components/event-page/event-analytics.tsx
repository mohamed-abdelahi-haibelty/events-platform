"use client";

import { useEffect, type MouseEvent, type ReactNode } from "react";

const loadTrack = () => import("@/lib/analytics/track").then((module) => module.track);

/** Reports `event_viewed` once per page view. The analytics module loads after paint. */
export function EventViewTracker() {
  useEffect(() => {
    void loadTrack().then((track) => track("event_viewed", {}));
  }, []);
  return null;
}

/**
 * The analytics names a link may carry in `data-analytics`: `calendar:<method>`,
 * `share:<channel>` or `website:<source>`. Anything else is ignored.
 */
export function reportAnalyticsClick(value: string | null) {
  const [kind, name] = (value ?? "").split(":");
  void loadTrack().then((track) => {
    if (kind === "calendar" && (name === "ics" || name === "google" || name === "outlook"))
      track("event_added_to_calendar", { method: name });
    else if (kind === "website" && (name === "event" || name === "organizer"))
      track("organizer_website_clicked", { source: name });
    else if (
      kind === "share" &&
      (name === "whatsapp" ||
        name === "telegram" ||
        name === "facebook" ||
        name === "x" ||
        name === "email")
    )
      track("event_shared", { channel: name });
  });
}

/** Reports clicks on the links inside that carry a `data-analytics` name. */
export function AnalyticsClicks({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  function onClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest("a[data-analytics]");
    if (link) reportAnalyticsClick(link.getAttribute("data-analytics"));
  }
  return (
    <div className={className} onClickCapture={onClickCapture}>
      {children}
    </div>
  );
}
