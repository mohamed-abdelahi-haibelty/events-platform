import { describe, expect, test } from "vitest";

import {
  canDecideEvent,
  decisionsForEvent,
  planEventDecision,
  reviewReason,
  type EventDecision,
} from "./moderation";

const state = (status: Parameters<typeof canDecideEvent>[0]["status"], recheckPending = false) => ({
  status,
  recheckPending,
});

describe("event moderation decisions", () => {
  test("a submitted event can only be published or returned", () => {
    expect(decisionsForEvent(state("submitted"))).toEqual(["publish", "return"]);
  });

  test("a published event can be unpublished or cancelled, and confirmed only after a change", () => {
    expect(decisionsForEvent(state("published"))).toEqual(["unpublish", "cancel"]);
    expect(decisionsForEvent(state("published", true))).toEqual(["confirm", "unpublish", "cancel"]);
  });

  test("drafts, returned, cancelled and archived events take no decision", () => {
    for (const status of ["draft", "rejected", "cancelled", "archived"] as const)
      expect(decisionsForEvent(state(status, true))).toEqual([]);
  });

  test("publishing never applies to a published event, returning never to a draft", () => {
    expect(canDecideEvent(state("published"), "publish")).toBe(false);
    expect(canDecideEvent(state("draft"), "return")).toBe(false);
    expect(canDecideEvent(state("submitted", true), "confirm")).toBe(false);
  });

  test("each decision has its status, audit action, reason rule and email", () => {
    const plans = Object.fromEntries(
      (["publish", "return", "confirm", "unpublish", "cancel"] as EventDecision[]).map((d) => [
        d,
        planEventDecision(d),
      ]),
    );
    expect(plans).toEqual({
      publish: {
        to: "published",
        audit: "event.published",
        needsReason: false,
        email: "event-published",
      },
      return: {
        to: "rejected",
        audit: "event.returned",
        needsReason: true,
        email: "event-returned",
      },
      confirm: {
        to: "published",
        audit: "event.recheck_confirmed",
        needsReason: false,
        email: null,
      },
      unpublish: { to: "archived", audit: "event.unpublished", needsReason: true, email: null },
      cancel: { to: "cancelled", audit: "event.cancelled", needsReason: true, email: null },
    });
  });

  test("the review tab holds new submissions and changed published events", () => {
    expect(reviewReason(state("submitted"))).toBe("submitted");
    expect(reviewReason(state("published", true))).toBe("changed");
    expect(reviewReason(state("published"))).toBeNull();
    expect(reviewReason(state("archived", true))).toBeNull();
  });
});
