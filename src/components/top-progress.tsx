"use client";

import { useEffect, useState } from "react";

/** Mount inside a pending region; fast transitions finish before the bar appears. */
export function TopProgress() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 300);
    return () => window.clearTimeout(timer);
  }, []);

  return visible ? (
    <div data-slot="top-progress" aria-hidden="true" className="top-progress" />
  ) : null;
}
