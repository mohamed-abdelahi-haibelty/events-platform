import { describe, expect, test } from "vitest";

import {
  canMoveTo,
  isFollowUpDue,
  isOpenStatus,
  nextStatuses,
  progressOf,
  SUPPORT_STATUSES,
} from "./status";

test("the organizer sees three steps: waiting for the call, in progress, finished", () => {
  expect(SUPPORT_STATUSES.map((status) => [status, progressOf(status)])).toEqual([
    ["new", "waiting"],
    ["contacted", "inProgress"],
    ["proposal_sent", "inProgress"],
    ["won", "inProgress"],
    ["lost", "finished"],
    ["closed", "finished"],
  ]);
});

describe("support request status transitions", () => {
  test("a new request can be contacted, proposed, won, lost or closed", () => {
    expect(nextStatuses("new")).toEqual(["contacted", "proposal_sent", "won", "lost", "closed"]);
  });

  test("the pipeline moves forward, never back to new", () => {
    for (const status of SUPPORT_STATUSES) expect(canMoveTo(status, "new")).toBe(false);
    expect(canMoveTo("contacted", "proposal_sent")).toBe(true);
    expect(canMoveTo("proposal_sent", "contacted")).toBe(false);
    expect(canMoveTo("proposal_sent", "won")).toBe(true);
  });

  test("won and lost can only be closed; closed is final", () => {
    expect(nextStatuses("won")).toEqual(["closed"]);
    expect(nextStatuses("lost")).toEqual(["closed"]);
    expect(nextStatuses("closed")).toEqual([]);
  });

  test("staying on the same status is not a transition", () => {
    for (const status of SUPPORT_STATUSES) expect(canMoveTo(status, status)).toBe(false);
  });

  test("only new, contacted and proposal sent are open", () => {
    expect(SUPPORT_STATUSES.filter(isOpenStatus)).toEqual(["new", "contacted", "proposal_sent"]);
  });
});

describe("follow-up reminders", () => {
  test("an open request is due on and after its follow-up date", () => {
    expect(isFollowUpDue({ status: "contacted", followUpOn: "2026-11-22" }, "2026-11-22")).toBe(
      true,
    );
    expect(isFollowUpDue({ status: "contacted", followUpOn: "2026-11-20" }, "2026-11-22")).toBe(
      true,
    );
    expect(isFollowUpDue({ status: "contacted", followUpOn: "2026-11-23" }, "2026-11-22")).toBe(
      false,
    );
  });

  test("no date, or a finished request, is never due", () => {
    expect(isFollowUpDue({ status: "new", followUpOn: null }, "2026-11-22")).toBe(false);
    expect(isFollowUpDue({ status: "won", followUpOn: "2026-11-01" }, "2026-11-22")).toBe(false);
  });
});
