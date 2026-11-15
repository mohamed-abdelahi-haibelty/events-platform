import { expect, test } from "vitest";

import { planOrganizerDecision } from "./decision";

test("each decision has a target status, an audit action and, for approve/refuse, an email", () => {
  expect(planOrganizerDecision("approve")).toEqual({
    to: "approved",
    audit: "organizer.approved",
    email: "organizer-approved",
  });
  expect(planOrganizerDecision("reject")).toEqual({
    to: "rejected",
    audit: "organizer.rejected",
    email: "organizer-rejected",
  });
  expect(planOrganizerDecision("suspend")).toEqual({
    to: "suspended",
    audit: "organizer.suspended",
    email: null,
  });
  expect(planOrganizerDecision("reinstate")).toEqual({
    to: "approved",
    audit: "organizer.reinstated",
    email: null,
  });
});

test("the decisions offered follow the allowed transitions of the current status", async () => {
  const { decisionsFor } = await import("./decision");
  expect(decisionsFor("pending")).toEqual(["approve", "reject"]);
  expect(decisionsFor("approved")).toEqual(["suspend"]);
  expect(decisionsFor("suspended")).toEqual(["reinstate"]);
  expect(decisionsFor("rejected")).toEqual([]);
});

test("approve never lifts a suspension and reinstate never approves an application", async () => {
  const { canDecide } = await import("./decision");
  expect(canDecide("suspended", "approve")).toBe(false);
  expect(canDecide("pending", "reinstate")).toBe(false);
  expect(canDecide("approved", "approve")).toBe(false);
  expect(canDecide("rejected", "reject")).toBe(false);
});
