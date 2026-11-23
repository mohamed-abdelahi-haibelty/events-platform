import { allowsAnalytics } from "@/lib/analytics/consent";
import type { EventProperties, ExactEventProperties } from "@/lib/analytics/events";
import type { InstallEvent } from "@/lib/analytics/track";

export function recordInstallEvent<E extends InstallEvent, P extends EventProperties<E>>(
  event: E,
  properties: ExactEventProperties<E, P>,
) {
  if (
    !allowsAnalytics() ||
    !["preview", "production"].includes(process.env.NEXT_PUBLIC_APP_ENV ?? "") ||
    !process.env.NEXT_PUBLIC_POSTHOG_KEY ||
    !process.env.NEXT_PUBLIC_POSTHOG_HOST
  )
    return;

  void import("@/lib/analytics/track").then(({ trackInstall }) =>
    trackInstall<E, P>(event, properties),
  );
}
