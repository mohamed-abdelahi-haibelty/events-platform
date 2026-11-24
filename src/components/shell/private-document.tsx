"use client";

import { useEffect } from "react";

/** Browser policies belong to the original HTML document, including during soft navigation. */
export function PrivateDocument() {
  useEffect(() => {
    const [navigation] = performance.getEntriesByType("navigation");
    if (
      !document.querySelector("script[nonce]") &&
      !(navigation instanceof PerformanceNavigationTiming && navigation.type === "reload")
    ) {
      window.location.reload();
    }
  }, []);
  return null;
}
