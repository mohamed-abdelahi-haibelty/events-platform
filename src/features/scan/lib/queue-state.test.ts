import { describe, expect, it } from "vitest";

import { retryDelay, scanTransition } from "./queue-state";

describe("scan queue", () => {
  const clientUuid = "scan";

  it("removes synced and duplicate items, keeps a retry pending and retains a rejection", () => {
    expect(scanTransition({ clientUuid, outcome: "synced" })).toEqual({ kind: "remove" });
    expect(scanTransition({ clientUuid, outcome: "duplicate", at: "now", method: "qr" })).toEqual({
      kind: "remove",
    });
    expect(scanTransition({ clientUuid, outcome: "retry" })).toEqual({ kind: "keep" });
    expect(
      scanTransition({ clientUuid, outcome: "rejected", code: "REGISTRATION_CANCELLED" }),
    ).toEqual({
      kind: "reject",
      code: "REGISTRATION_CANCELLED",
    });
  });

  it("backs off exponentially, jitters each delay and caps repeated failures", () => {
    expect(retryDelay(1, 0)).toBe(500);
    expect(retryDelay(1, 0.5)).toBe(750);
    expect(retryDelay(2, 1)).toBe(2000);
    expect(retryDelay(20, 1)).toBe(60_000);
  });
});
