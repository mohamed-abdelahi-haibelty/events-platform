import { describe, expect, test } from "vitest";

import { notificationCategory } from "@/db/schema/notifications";

import {
  buildPushPayload,
  decidePush,
  eventTag,
  isSameLocalDay,
  PUSH_CATEGORIES,
  quietHoursEnd,
  startOfLocalDay,
  type PushInput,
} from "./policy";

const quiet = { start: "22:00", end: "08:00" };
const base = (overrides: Partial<PushInput> = {}): PushInput => ({
  category: "event_day",
  now: new Date("2026-11-20T10:00:00Z"),
  expiresAt: new Date("2026-11-20T21:00:00Z"),
  bypassQuietHours: false,
  categoryEnabled: true,
  quiet,
  timeZone: "Africa/Nouakchott",
  activeSubscriptions: 1,
  sentToday: 0,
  ...overrides,
});

describe("push sending rules", () => {
  test("the categories match the database enum", () => {
    expect(PUSH_CATEGORIES).toEqual(notificationCategory.enumValues);
  });

  test("a user without an active subscription gets no push", () => {
    expect(decidePush(base({ activeSubscriptions: 0 }))).toEqual({
      kind: "skip",
      reason: "no_subscription",
    });
  });

  test("a category turned off is never pushed", () => {
    expect(decidePush(base({ categoryEnabled: false }))).toEqual({
      kind: "skip",
      reason: "category_off",
    });
  });

  test("allowed outside quiet hours, under the cap", () => {
    expect(decidePush(base({ sentToday: 2 }))).toEqual({ kind: "send" });
  });

  test("at most 3 a day, except changes and cancellations", () => {
    expect(decidePush(base({ sentToday: 3 }))).toEqual({ kind: "skip", reason: "daily_cap" });
    expect(decidePush(base({ category: "for_you", sentToday: 5 }))).toEqual({
      kind: "skip",
      reason: "daily_cap",
    });
    expect(decidePush(base({ category: "event_changed", sentToday: 9 }))).toEqual({
      kind: "send",
    });
    expect(decidePush(base({ category: "event_cancelled", sentToday: 9 }))).toEqual({
      kind: "send",
    });
  });

  test("quiet hours delay to their end, in the subscription's time zone", () => {
    // 23:30 in Nouakchott (UTC+0) → 08:00 the next morning.
    expect(
      decidePush(
        base({
          now: new Date("2026-11-19T23:30:00Z"),
          expiresAt: new Date("2026-11-20T21:00:00Z"),
        }),
      ),
    ).toEqual({ kind: "delay", until: new Date("2026-11-20T08:00:00Z") });
    // 06:00 UTC is 09:00 in Riyadh (UTC+3): outside quiet hours there.
    expect(
      decidePush(base({ now: new Date("2026-11-20T06:00:00Z"), timeZone: "Asia/Riyadh" })),
    ).toEqual({ kind: "send" });
    // 06:00 UTC is 07:00 in Paris (UTC+1): delayed to 08:00 Paris = 07:00 UTC.
    expect(
      decidePush(base({ now: new Date("2026-11-20T06:00:00Z"), timeZone: "Europe/Paris" })),
    ).toEqual({ kind: "delay", until: new Date("2026-11-20T07:00:00Z") });
  });

  test("a same-day cancellation is sent during quiet hours", () => {
    expect(
      decidePush(
        base({
          category: "event_cancelled",
          bypassQuietHours: true,
          now: new Date("2026-11-20T06:00:00Z"),
        }),
      ),
    ).toEqual({ kind: "send" });
  });

  test("a notification that would arrive too late is skipped", () => {
    expect(decidePush(base({ now: new Date("2026-11-20T21:00:00Z") }))).toEqual({
      kind: "skip",
      reason: "expired",
    });
    expect(
      decidePush(
        base({
          now: new Date("2026-11-20T06:00:00Z"),
          expiresAt: new Date("2026-11-20T07:00:00Z"),
        }),
      ),
    ).toEqual({ kind: "skip", reason: "expired" });
  });

  test("quiet hours that do not cross midnight, and none when start equals end", () => {
    const day = { start: "13:00", end: "15:00" };
    const tz = "Africa/Nouakchott";
    expect(quietHoursEnd(new Date("2026-11-20T14:00:00Z"), tz, day)).toEqual(
      new Date("2026-11-20T15:00:00Z"),
    );
    expect(quietHoursEnd(new Date("2026-11-20T15:00:00Z"), tz, day)).toBeNull();
    expect(
      quietHoursEnd(new Date("2026-11-20T03:00:00Z"), tz, { start: "08:00", end: "08:00" }),
    ).toBeNull();
  });

  test("local days for the cap and the same-day rule", () => {
    expect(startOfLocalDay(new Date("2026-11-20T01:00:00Z"), "Asia/Riyadh")).toEqual(
      new Date("2026-11-19T21:00:00Z"),
    );
    const tz = "Asia/Riyadh";
    // 08:00 and 23:00 on the 20th in Riyadh; then 23:00 and 00:00 the next day.
    expect(
      isSameLocalDay(new Date("2026-11-20T05:00:00Z"), new Date("2026-11-20T20:00:00Z"), tz),
    ).toBe(true);
    expect(
      isSameLocalDay(new Date("2026-11-20T20:00:00Z"), new Date("2026-11-20T21:00:00Z"), tz),
    ).toBe(false);
  });

  test("one tag per event", () => {
    expect(eventTag("e1")).toBe("event-e1");
    expect(eventTag("e1")).toBe(eventTag("e1"));
    expect(eventTag("e2")).not.toBe(eventTag("e1"));
  });
});

describe("push payload", () => {
  test("cuts the title to 40 and the text to 110 characters, keeps two actions", () => {
    const payload = buildPushPayload({
      id: "n1",
      title: "T".repeat(60),
      body: "B".repeat(200),
      url: "/fr/cartes/abc",
      tag: "event-e1",
      actions: [
        { action: "card", title: "Ouvrir ma carte", url: "/fr/cartes/abc" },
        { action: "directions", title: "Itinéraire", url: "https://maps.example/x" },
        { action: "extra", title: "Extra", url: "/fr" },
      ],
    });
    expect([...payload.title]).toHaveLength(40);
    expect(payload.title.endsWith("…")).toBe(true);
    expect([...payload.body]).toHaveLength(110);
    expect(payload.actions).toHaveLength(2);
    expect(payload).toMatchObject({
      id: "n1",
      url: "/fr/cartes/abc",
      tag: "event-e1",
      icon: "/notifications/icon-192.png",
      badge: "/notifications/badge-96.png",
    });
  });

  test("short texts are kept as they are", () => {
    const payload = buildPushPayload({
      id: "n1",
      title: "Demain : English Night",
      body: "Ouvrez votre carte.",
      url: "/fr",
      tag: "event-e1",
      actions: [],
    });
    expect(payload.title).toBe("Demain : English Night");
    expect(payload.body).toBe("Ouvrez votre carte.");
  });
});
