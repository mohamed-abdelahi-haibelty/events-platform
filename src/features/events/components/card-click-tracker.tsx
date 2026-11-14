"use client";

import type { MouseEvent, ReactNode } from "react";

type Props = {
  source: "home" | "calendar" | "for_you";
  className?: string;
  children: ReactNode;
};

/**
 * Reports `event_card_clicked` for clicks on the cards inside, with the card's
 * position only. The analytics module loads on the first click, not with the page.
 */
export function CardClickTracker({ source, className, children }: Props) {
  function onClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (!(event.target instanceof Element) || !event.target.closest("a")) return;
    const item = event.target.closest("[data-card-position]");
    const position = Number(item?.getAttribute("data-card-position"));
    if (!Number.isInteger(position)) return;
    void import("@/lib/analytics/track").then(({ track }) =>
      track("event_card_clicked", { source, position }),
    );
  }
  return (
    <div className={className} onClickCapture={onClickCapture}>
      {children}
    </div>
  );
}
