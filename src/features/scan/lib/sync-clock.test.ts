import { describe, expect, it } from "vitest";

import { boundScanTime, compareScanOrder } from "./sync-clock";

const receivedAt = new Date("2026-11-21T10:00:00Z");

describe("offline scan ordering", () => {
  it("accepts a scan from a previous event day and caps a small future skew at receipt", () => {
    const yesterday = new Date("2026-11-20T10:00:00Z");
    expect(boundScanTime(yesterday, receivedAt)).toEqual(yesterday);
    expect(boundScanTime(new Date("2026-11-21T10:05:00Z"), receivedAt)).toEqual(receivedAt);
  });

  it("rejects invalid times and a clock more than five minutes ahead", () => {
    expect(boundScanTime(new Date("invalid"), receivedAt)).toBeNull();
    expect(boundScanTime(new Date("2026-11-21T10:05:00.001Z"), receivedAt)).toBeNull();
  });

  it("compares scan time first and client UUID for equal times", () => {
    const first = { checkedInAt: receivedAt, clientUuid: "a" };
    const second = { checkedInAt: receivedAt, clientUuid: "b" };
    const later = { checkedInAt: new Date(receivedAt.getTime() + 1), clientUuid: "a" };
    expect(compareScanOrder(first, second)).toBeLessThan(0);
    expect(compareScanOrder(second, first)).toBeGreaterThan(0);
    expect(compareScanOrder(second, later)).toBeLessThan(0);
    expect(compareScanOrder(first, first)).toBe(0);
  });
});
