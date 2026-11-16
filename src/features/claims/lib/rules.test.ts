import { describe, expect, it } from "vitest";

import { approvalRefusal, claimRefusal } from "./rules";

const ORG = "0196f6a0-0000-7000-8000-000000000001";
const open = { status: "published" as const, organizerId: null };

describe("claimRefusal", () => {
  it("accepts a published event without organizer, for a pending or approved organizer", () => {
    expect(
      claimRefusal({ event: open, organizerStatus: "approved", hasPendingClaim: false }),
    ).toBeNull();
    expect(
      claimRefusal({ event: open, organizerStatus: "pending", hasPendingClaim: false }),
    ).toBeNull();
  });

  it("refuses an event that is not an unclaimed published one", () => {
    for (const event of [
      null,
      { status: "draft" as const, organizerId: null },
      { status: "cancelled" as const, organizerId: null },
      { status: "published" as const, organizerId: ORG },
    ])
      expect(claimRefusal({ event, organizerStatus: "approved", hasPendingClaim: false })).toBe(
        "EVENT_NOT_CLAIMABLE",
      );
  });

  it("needs an organizer record that is not refused", () => {
    expect(claimRefusal({ event: open, organizerStatus: null, hasPendingClaim: false })).toBe(
      "ORGANIZER_REQUIRED",
    );
    expect(claimRefusal({ event: open, organizerStatus: "rejected", hasPendingClaim: false })).toBe(
      "ORGANIZER_REQUIRED",
    );
    expect(
      claimRefusal({ event: open, organizerStatus: "suspended", hasPendingClaim: false }),
    ).toBe("ORGANIZER_NOT_APPROVED");
  });

  it("allows one pending claim per organizer per event", () => {
    expect(claimRefusal({ event: open, organizerStatus: "approved", hasPendingClaim: true })).toBe(
      "CLAIM_PENDING",
    );
  });
});

describe("approvalRefusal", () => {
  const ready = {
    claimStatus: "pending" as const,
    eventOrganizerId: null,
    organizerStatus: "approved" as const,
  };

  it("approves a pending claim on an unclaimed event by an approved organizer", () => {
    expect(approvalRefusal(ready)).toBeNull();
  });

  it("refuses a decided claim or an event already claimed", () => {
    expect(approvalRefusal({ ...ready, claimStatus: "rejected" })).toBe("INVALID_TRANSITION");
    expect(approvalRefusal({ ...ready, eventOrganizerId: ORG })).toBe("EVENT_NOT_CLAIMABLE");
  });

  it("waits for the organizer's own approval", () => {
    expect(approvalRefusal({ ...ready, organizerStatus: "pending" })).toBe(
      "ORGANIZER_NOT_APPROVED",
    );
    expect(approvalRefusal({ ...ready, organizerStatus: "suspended" })).toBe(
      "ORGANIZER_NOT_APPROVED",
    );
  });
});
