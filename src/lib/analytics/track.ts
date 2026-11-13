import {
  parseEvent,
  type AnalyticsEvent,
  type EventName,
  type EventProperties,
  type ExactEventProperties,
} from "./events";

let capture: ((event: AnalyticsEvent) => void) | undefined;

/** The deferred runtime installs the transport; calls before then are deliberately dropped. */
export function setAnalyticsCapture(next: (event: AnalyticsEvent) => void): void {
  capture = next;
}

/** Invalid events never escape, even from JavaScript callers or untrusted runtime data. */
export function track<E extends EventName, P extends EventProperties<E>>(
  event: E,
  properties: ExactEventProperties<E, P>,
): boolean {
  const parsed = parseEvent(event, properties);
  if (!parsed || !capture) return false;
  try {
    capture(parsed);
    return true;
  } catch {
    console.warn("analytics_unavailable");
    return false;
  }
}
