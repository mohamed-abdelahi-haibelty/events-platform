import { describe, expect, test } from "vitest";

import type { OfflineCard } from "@/lib/pwa/idb";

import { planCardSync, type SyncedCard } from "./device-sync";

const NOW = new Date("2026-11-16T12:00:00Z");
const card = (token: string, overrides: Partial<SyncedCard> = {}): SyncedCard => ({
  cardToken: token,
  path: `/fr/carte/${token}`,
  title: `Event ${token}`,
  startsAt: "2026-11-20T21:00:00.000Z",
  endsAt: "2026-11-20T23:00:00.000Z",
  timeZone: "Africa/Nouakchott",
  status: "confirmed",
  ...overrides,
});
const stored = (token: string, savedAt: string | null): OfflineCard => ({
  cardToken: token,
  path: `/fr/carte/${token}`,
  title: `Event ${token}`,
  startsAt: "2026-11-20T21:00:00.000Z",
  timeZone: "Africa/Nouakchott",
  status: "confirmed",
  savedAt,
});

describe("planCardSync", () => {
  test("upcoming confirmed cards are kept and saved for offline once", () => {
    const plan = planCardSync([card("a"), card("b")], [stored("a", "2026-11-15T10:00:00Z")], NOW);
    expect(plan.keep.map((entry) => [entry.cardToken, entry.savedAt])).toEqual([
      ["a", "2026-11-15T10:00:00Z"],
      ["b", null],
    ]);
    expect(plan.save).toEqual(["/fr/carte/b"]);
    expect(plan.remove).toEqual([]);
  });

  test("cancelled cards are removed from the device on the next sync", () => {
    const plan = planCardSync(
      [card("a", { status: "cancelled" })],
      [stored("a", "2026-11-15T10:00:00Z")],
      NOW,
    );
    expect(plan.keep).toEqual([]);
    expect(plan.remove).toEqual([{ cardToken: "a", path: "/fr/carte/a" }]);
  });

  test("cards no longer in the account are removed too", () => {
    const plan = planCardSync([], [stored("gone", "2026-11-15T10:00:00Z")], NOW);
    expect(plan.remove).toEqual([{ cardToken: "gone", path: "/fr/carte/gone" }]);
  });

  test("past events stay in the list without downloading their page again", () => {
    const past = card("p", { endsAt: "2026-11-01T23:00:00.000Z" });
    const plan = planCardSync([past], [], NOW);
    expect(plan.keep.map((entry) => entry.cardToken)).toEqual(["p"]);
    expect(plan.save).toEqual([]);
  });

  test("refreshes saved HTML when a stamp is added or cleared and retries until saved", () => {
    const savedAt = "2026-11-20T20:00:00.000Z";
    const checkedInAt = "2026-11-20T21:15:00.000Z";
    const afterEnd = new Date("2026-11-20T23:30:00Z");
    const checked = card("a", { checkedInAt });
    const device = stored("a", savedAt);
    const pending = planCardSync([checked], [device], afterEnd);
    expect(pending.save).toEqual([checked.path]);
    expect(pending.keep[0]?.checkedInAt).toBe(checkedInAt);
    expect(planCardSync([checked], pending.keep, afterEnd).save).toEqual([checked.path]);

    const synced = { ...device, checkedInAt, savedCheckedInAt: checkedInAt };
    expect(planCardSync([checked], [synced], afterEnd).save).toEqual([]);
    expect(planCardSync([card("a")], [synced], afterEnd).save).toEqual([checked.path]);
  });
});

test("a design change refreshes a saved page and retries when the saved revision is older", () => {
  const base = {
    cardToken: "card",
    path: "/fr/carte/card",
    title: "Event",
    status: "confirmed" as const,
    timeZone: "UTC",
    startsAt: "2026-11-20T10:00:00Z",
  };
  const account = {
    ...base,
    endsAt: "2026-11-20T18:00:00Z",
    designRevision: "custom",
  };
  const device = { ...base, savedAt: "2026-11-20T09:00:00Z", savedDesignRevision: null };
  const now = new Date("2026-11-21T10:00:00Z");
  const changed = planCardSync([account], [device], now);
  expect(changed.save).toEqual([base.path]);
  expect(changed.keep[0]?.savedDesignRevision).toBeNull();
  expect(planCardSync([account], changed.keep, now).save).toEqual([base.path]);
  const saved = { ...device, savedDesignRevision: "custom" };
  expect(planCardSync([account], [saved], now).save).toEqual([]);
  expect(planCardSync([{ ...account, designRevision: null }], [saved], now).save).toEqual([
    base.path,
  ]);
});
