import { describe, expect, it } from "vitest";

import { encodeKeysetCursor } from "@/lib/keyset-cursor";

import {
  claimState,
  parseSeededListParams,
  seededDestination,
  seededListQuery,
} from "./seeded-list";

const cursor = { at: "2026-11-16T10:00:00.123456Z", id: "0196f6a0-0000-7000-8000-000000000001" };

describe("seeded list params", () => {
  it("defaults to every added event, first page", () => {
    const defaults = { tab: "all", when: "upcoming", q: null, cursor: null, back: false };
    expect(parseSeededListParams({})).toEqual(defaults);
    expect(parseSeededListParams({ tab: "nope", when: "later", q: " ", cursor: "%%" })).toEqual(
      defaults,
    );
  });

  it("reads a known tab and a valid cursor", () => {
    expect(
      parseSeededListParams({
        tab: ["pending"],
        when: "past",
        q: "  Forum  ",
        cursor: encodeKeysetCursor(cursor),
      }),
    ).toEqual({ tab: "pending", when: "past", q: "Forum", cursor, back: false });
    expect(parseSeededListParams({ q: "x".repeat(121) }).q).toBeNull();
  });

  it("leaves defaults out of links and restarts a new tab on page one", () => {
    const current = {
      tab: "pending" as const,
      when: "past" as const,
      q: "forum",
      cursor,
      back: true,
    };
    expect(seededListQuery(current, { tab: "all", when: "upcoming", q: null })).toEqual({});
    expect(seededListQuery(current, { cursor })).toEqual({
      tab: "pending",
      when: "past",
      q: "forum",
      cursor: encodeKeysetCursor(cursor),
    });
  });
});

describe("claimState", () => {
  it("is claimed once the event has an organizer, pending while a claim waits", () => {
    expect(claimState({ organizerId: null, pendingClaimId: null })).toBe("unclaimed");
    expect(claimState({ organizerId: null, pendingClaimId: cursor.id })).toBe("pending");
    expect(claimState({ organizerId: cursor.id, pendingClaimId: null })).toBe("claimed");
  });

  it("names where a row leads: the waiting claim, the organizer's event, or the editor", () => {
    expect(
      seededDestination({ organizerId: null, pendingClaimId: cursor.id, status: "published" }),
    ).toBe("claim");
    expect(
      seededDestination({ organizerId: cursor.id, pendingClaimId: null, status: "published" }),
    ).toBe("moderation");
    expect(
      seededDestination({ organizerId: null, pendingClaimId: null, status: "published" }),
    ).toBe("editor");
    expect(
      seededDestination({ organizerId: null, pendingClaimId: null, status: "cancelled" }),
    ).toBe("closed");
  });
});
