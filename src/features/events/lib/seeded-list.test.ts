import { describe, expect, it } from "vitest";

import { encodeKeysetCursor } from "@/lib/keyset-cursor";

import { claimState, parseSeededListParams, seededListQuery } from "./seeded-list";

const cursor = { at: "2026-11-16T10:00:00.123456Z", id: "0196f6a0-0000-7000-8000-000000000001" };

describe("seeded list params", () => {
  it("defaults to every added event, first page", () => {
    expect(parseSeededListParams({})).toEqual({ tab: "all", cursor: null });
    expect(parseSeededListParams({ tab: "nope", cursor: "%%" })).toEqual({
      tab: "all",
      cursor: null,
    });
  });

  it("reads a known tab and a valid cursor", () => {
    expect(parseSeededListParams({ tab: ["pending"], cursor: encodeKeysetCursor(cursor) })).toEqual(
      {
        tab: "pending",
        cursor,
      },
    );
  });

  it("leaves defaults out of links and restarts a new tab on page one", () => {
    const current = { tab: "pending" as const, cursor };
    expect(seededListQuery(current, { tab: "all" })).toEqual({});
    expect(seededListQuery(current, { cursor })).toEqual({
      tab: "pending",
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
});
