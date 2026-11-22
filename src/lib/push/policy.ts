import { TZDate } from "@date-fns/tz";

import { PUSH } from "../config";
import { PUSH_CATEGORIES, type PushCategory } from "./categories";

/**
 * Web push sending rules (pure). The outbox drain asks `decidePush` for each queued
 * row; enqueueing writes the in-app row whatever the outcome.
 */
export { PUSH_CATEGORIES, type PushCategory };

/** The settings switch each category belongs to (`notification_preferences` columns). */
export const PREFERENCE_OF = {
  event_day: "eventDay",
  reminder_d1: "eventDay",
  event_changed: "eventUpdates",
  event_cancelled: "eventUpdates",
  card_updated: "cardUpdated",
  for_you: "forYou",
  org_account_events: "orgAccountEvents",
  org_capacity: "orgCapacity",
  org_daily_registrations: "orgDailyRegistrations",
  org_actions: "orgActions",
  event_day_scanner: "eventDayScanner",
  scan_invite: "scanInvite",
  admin_queue: "adminQueue",
} as const satisfies Record<PushCategory, string>;
export type PreferenceKey = (typeof PREFERENCE_OF)[PushCategory];

export const PUSH_PREFERENCE_DEFAULTS = {
  eventDay: true,
  eventUpdates: true,
  cardUpdated: true,
  forYou: false,
  orgAccountEvents: true,
  orgCapacity: true,
  orgDailyRegistrations: false,
  orgActions: true,
  eventDayScanner: true,
  scanInvite: true,
  adminQueue: true,
} satisfies Record<PreferenceKey, boolean>;

/** Service information: not limited by, and not counted in, the daily cap. */
const CAP_EXEMPT: ReadonlySet<PushCategory> = new Set(["event_changed", "event_cancelled"]);
export const isCapExempt = (category: PushCategory) => CAP_EXEMPT.has(category);

export type QuietHours = { start: string; end: string };

const minutesOf = (value: string) => {
  const [hours = 0, minutes = 0] = value.split(":").map(Number);
  return hours * 60 + minutes;
};

/** When the quiet hours `now` falls in end, or null outside them (start = end: none). */
export function quietHoursEnd(now: Date, timeZone: string, quiet: QuietHours): Date | null {
  const local = new TZDate(now, timeZone);
  const minute = local.getHours() * 60 + local.getMinutes();
  const start = minutesOf(quiet.start);
  const end = minutesOf(quiet.end);
  if (start === end) return null;
  const inside = start < end ? minute >= start && minute < end : minute >= start || minute < end;
  if (!inside) return null;
  const dayOffset = minute < end ? 0 : 1;
  return new TZDate(
    local.getFullYear(),
    local.getMonth(),
    local.getDate() + dayOffset,
    Math.floor(end / 60),
    end % 60,
    0,
    timeZone,
  );
}

/** Midnight of `now`'s day in `timeZone`, as an instant. */
export function startOfLocalDay(now: Date, timeZone: string): Date {
  const local = new TZDate(now, timeZone);
  return new TZDate(local.getFullYear(), local.getMonth(), local.getDate(), timeZone);
}

export function isSameLocalDay(a: Date, b: Date, timeZone: string): boolean {
  return startOfLocalDay(a, timeZone).getTime() === startOfLocalDay(b, timeZone).getTime();
}

export const eventTag = (eventId: string) => `event-${eventId}`;

export type PushInput = {
  category: PushCategory;
  now: Date;
  expiresAt: Date;
  bypassQuietHours: boolean;
  categoryEnabled: boolean;
  quiet: QuietHours;
  /** The user's most recent active subscription's time zone. */
  timeZone: string;
  activeSubscriptions: number;
  /** Capped pushes already sent to the user since their local midnight. */
  sentToday: number;
};

export type PushSkipReason = "no_subscription" | "category_off" | "expired" | "daily_cap";
export type PushDecision =
  { kind: "send" } | { kind: "delay"; until: Date } | { kind: "skip"; reason: PushSkipReason };

export function decidePush(input: PushInput): PushDecision {
  if (input.activeSubscriptions === 0) return { kind: "skip", reason: "no_subscription" };
  if (!input.categoryEnabled) return { kind: "skip", reason: "category_off" };
  if (input.now >= input.expiresAt) return { kind: "skip", reason: "expired" };
  if (!input.bypassQuietHours) {
    const until = quietHoursEnd(input.now, input.timeZone, input.quiet);
    if (until) {
      return until >= input.expiresAt
        ? { kind: "skip", reason: "expired" }
        : { kind: "delay", until: new Date(until.getTime()) };
    }
  }
  if (!isCapExempt(input.category) && input.sentToday >= PUSH.dailyCap)
    return { kind: "skip", reason: "daily_cap" };
  return { kind: "send" };
}

export type PushAction = { action: string; title: string; url: string };

const cut = (text: string, max: number) => {
  const chars = [...text];
  return chars.length <= max ? text : `${chars.slice(0, max - 1).join("")}…`;
};

/** What the service worker receives: short texts, at most two buttons, no image. */
export function buildPushPayload(input: {
  id: string;
  title: string;
  body: string;
  url: string;
  tag: string;
  actions: readonly PushAction[];
}) {
  return {
    id: input.id,
    title: cut(input.title, PUSH.titleMaxLength),
    body: cut(input.body, PUSH.bodyMaxLength),
    url: input.url,
    tag: input.tag,
    icon: PUSH.icon,
    badge: PUSH.badge,
    actions: input.actions
      .slice(0, PUSH.maxActions)
      .map((entry) => ({ ...entry, title: cut(entry.title, PUSH.titleMaxLength) })),
  };
}
export type PushPayload = ReturnType<typeof buildPushPayload>;
