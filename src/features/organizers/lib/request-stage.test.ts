import { describe, expect, it } from "vitest";

import { pendingHeadline } from "./request-stage";

const sentAt = new Date("2026-12-10T10:00:00Z");
const minutes = (count: number) => new Date(sentAt.getTime() + count * 60_000);

describe("pendingHeadline", () => {
  it("says the request was sent right after sending it", () => {
    expect(pendingHeadline(sentAt, minutes(0), 60)).toBe("sent");
    expect(pendingHeadline(sentAt, minutes(59), 60)).toBe("sent");
  });

  it("says the review is under way once the person comes back later", () => {
    expect(pendingHeadline(sentAt, minutes(60), 60)).toBe("reviewing");
    expect(pendingHeadline(sentAt, minutes(60 * 24 * 3), 60)).toBe("reviewing");
  });

  it("treats a clock behind the submission as just sent", () => {
    expect(pendingHeadline(sentAt, minutes(-5), 60)).toBe("sent");
  });
});
