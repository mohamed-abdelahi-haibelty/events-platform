"use client";

import { type ReactNode, useEffect, useRef } from "react";

import { claimStampAnimation } from "../offline";

export function AnimatedCardStamp({
  stampKey,
  children,
}: {
  stampKey: string;
  children: ReactNode;
}) {
  const stamp = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = stamp.current;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!node || typeof node.animate !== "function" || reducedMotion.matches) return;

    void claimStampAnimation(stampKey).then((firstVisit) => {
      if (!firstVisit || !node.isConnected || reducedMotion.matches) return;
      node.animate(
        [
          { opacity: 0, transform: "scale(1.8)" },
          { opacity: 1, transform: "scale(1)" },
        ],
        { duration: 500, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
    });
  }, [stampKey]);

  return (
    <div ref={stamp} className="rc-stamp">
      {children}
    </div>
  );
}
