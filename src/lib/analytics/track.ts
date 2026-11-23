import {
  parseEvent,
  type AnalyticsEvent,
  type EventName,
  type EventProperties,
  type ExactEventProperties,
} from "./events";

const pendingInstallEvents: AnalyticsEvent[] = [];

let capture: ((event: AnalyticsEvent) => void) | undefined;

/** The deferred runtime installs the transport; calls before then are deliberately dropped. */
export function setAnalyticsCapture(next: (event: AnalyticsEvent) => void): void {
  capture = next;
  for (const event of pendingInstallEvents.splice(0)) send(event);
}

/** Invalid events never escape, even from JavaScript callers or untrusted runtime data. */
export function track<E extends EventName, P extends EventProperties<E>>(
  event: E,
  properties: ExactEventProperties<E, P>,
): boolean {
  const parsed = parseEvent(event, properties);
  return parsed ? send(parsed) : false;
}

export type InstallEvent = Extract<
  EventName,
  `install_offer_${string}` | "app_installed" | "app_launched_standalone"
>;

/** First-paint milestones can arrive before the deferred transport. */
export function trackInstall<E extends InstallEvent, P extends EventProperties<E>>(
  event: E,
  properties: ExactEventProperties<E, P>,
): void {
  const parsed = parseEvent(event, properties);
  if (!parsed) return;
  if (capture) send(parsed);
  else if (pendingInstallEvents.length < 10) pendingInstallEvents.push(parsed);
}

function send(event: AnalyticsEvent): boolean {
  if (!capture) return false;
  try {
    capture(event);
    return true;
  } catch {
    console.warn("analytics_unavailable");
    return false;
  }
}
