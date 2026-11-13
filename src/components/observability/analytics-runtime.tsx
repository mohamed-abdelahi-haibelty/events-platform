"use client";

import { useReportWebVitals } from "next/web-vitals";
import { useLocale } from "next-intl";
import { useEffect, useRef } from "react";

import { LOCALES } from "@/lib/config";
import { initializeAnalytics } from "@/lib/analytics/posthog";
import { track } from "@/lib/analytics/track";
import { routeContext } from "@/lib/observability/route";
import { usePathname } from "@/lib/i18n/navigation";

// One draw per document, rather than one draw per individual metric callback.
const sampledVitals = Math.random() < 0.1;
const reportVitals: Parameters<typeof useReportWebVitals>[0] = (metric) => {
  if (!sampledVitals) return;
  const context = routeContext(metric.navigationURL || window.location.pathname);
  if (!context.locale) return;
  track("web_vital", {
    route: context.route,
    locale: context.locale,
    name: metric.name,
    value: metric.value,
    rating: metric.rating,
  });
};

export default function AnalyticsRuntime() {
  const pathname = usePathname();
  const locale = useLocale();
  const lastPage = useRef<string | null>(null);
  useReportWebVitals(reportVitals);
  useEffect(() => {
    initializeAnalytics();
    if (lastPage.current === window.location.pathname) return;
    lastPage.current = window.location.pathname;
    const context = routeContext(window.location.pathname);
    if (context.locale && LOCALES.includes(context.locale)) {
      track("$pageview", { route: context.route, locale: context.locale });
    }
  }, [pathname, locale]);
  return null;
}
