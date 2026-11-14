"use client";

import type { ReactNode } from "react";

/** The organizer's website, in a new tab, reported as `organizer_website_clicked`. */
export function OrganizerWebsiteLink({
  href,
  className,
  children,
}: {
  href: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() =>
        void import("@/lib/analytics/track").then(({ track }) =>
          track("organizer_website_clicked", { source: "organizer" }),
        )
      }
      className={className}
    >
      {children}
    </a>
  );
}
