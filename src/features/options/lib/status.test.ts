import { describe, expect, test } from "vitest";

import { optionRequestStatus, paidOption } from "@/db/schema/options";

import {
  OPEN_OPTION_STATUSES,
  OPTION_ACTIONS,
  OPTION_STATUSES,
  PAID_OPTIONS,
  PENDING_OPTION_STATUSES,
  availableActions,
  isOpenStatus,
  nextStatus,
  optionStage,
  type OptionAction,
  type OptionActor,
  type OptionStatus,
} from "./status";

/**
 * Every allowed step: [action, from, actor, to]. Anything else is refused. The price is
 * agreed and paid offline, so an administrator activates straight from any pending
 * state (older quoted, accepted and paid requests included).
 */
const ALLOWED: readonly [OptionAction, OptionStatus | null, OptionActor, OptionStatus][] = [
  ["request", null, "organizer", "requested"],
  ...PENDING_OPTION_STATUSES.map(
    (from) =>
      ["activate", from, "admin", "active"] as [
        OptionAction,
        OptionStatus,
        OptionActor,
        OptionStatus,
      ],
  ),
  ["deactivate", "active", "admin", "deactivated"],
  ...PENDING_OPTION_STATUSES.flatMap((from) =>
    (["organizer", "admin"] as const).map(
      (actor) =>
        ["cancel", from, actor, "cancelled"] as [
          OptionAction,
          OptionStatus,
          OptionActor,
          OptionStatus,
        ],
    ),
  ),
];

const FROM: readonly (OptionStatus | null)[] = [null, ...OPTION_STATUSES];
const ACTORS: readonly OptionActor[] = ["organizer", "admin"];

describe("option request state machine", () => {
  test.each(ALLOWED)("%s from %s by %s → %s", (action, from, actor, to) => {
    expect(nextStatus(from, action, actor)).toBe(to);
  });

  test("every other action, state and actor is refused", () => {
    let refused = 0;
    for (const action of OPTION_ACTIONS)
      for (const from of FROM)
        for (const actor of ACTORS) {
          const allowed = ALLOWED.find(
            ([a, f, who]) => a === action && f === from && who === actor,
          );
          if (allowed) continue;
          expect(nextStatus(from, action, actor), `${action} ${from} ${actor}`).toBeNull();
          refused += 1;
        }
    // 4 actions × 9 starting points × 2 actors, minus the allowed steps.
    expect(refused).toBe(OPTION_ACTIONS.length * FROM.length * ACTORS.length - ALLOWED.length);
  });

  test("only the organizer's own actions: request and cancel", () => {
    expect(OPTION_ACTIONS).toEqual(["request", "activate", "deactivate", "cancel"]);
    for (const from of FROM)
      for (const action of ["activate", "deactivate"] as const)
        expect(nextStatus(from, action, "organizer")).toBeNull();
  });

  test("an administrator never requests for the organizer", () => {
    for (const from of FROM) expect(nextStatus(from, "request", "admin")).toBeNull();
  });

  test("an active option cannot be cancelled, only deactivated by an administrator", () => {
    expect(nextStatus("active", "cancel", "organizer")).toBeNull();
    expect(nextStatus("active", "cancel", "admin")).toBeNull();
    expect(nextStatus("active", "deactivate", "admin")).toBe("deactivated");
  });

  test("closed requests (declined, cancelled, deactivated) accept no further step", () => {
    for (const from of ["declined", "cancelled", "deactivated"] as const) {
      expect(availableActions(from, "organizer")).toEqual([]);
      expect(availableActions(from, "admin")).toEqual([]);
    }
  });

  test("available actions per state and actor", () => {
    expect(availableActions(null, "organizer")).toEqual(["request"]);
    expect(availableActions("requested", "organizer")).toEqual(["cancel"]);
    expect(availableActions("requested", "admin")).toEqual(["activate", "cancel"]);
    expect(availableActions("quoted", "admin")).toEqual(["activate", "cancel"]);
    expect(availableActions("paid", "admin")).toEqual(["activate", "cancel"]);
    expect(availableActions("active", "admin")).toEqual(["deactivate"]);
    expect(availableActions("active", "organizer")).toEqual([]);
  });

  test("the database enums list the same options and states", () => {
    expect(paidOption.enumValues).toEqual([...PAID_OPTIONS]);
    expect(optionRequestStatus.enumValues).toEqual([...OPTION_STATUSES]);
  });

  test("open statuses block a second request for the same option", () => {
    expect(OPEN_OPTION_STATUSES).toEqual(["requested", "quoted", "accepted", "paid", "active"]);
    expect(isOpenStatus("active")).toBe(true);
    expect(isOpenStatus("declined")).toBe(false);
    expect(isOpenStatus("cancelled")).toBe(false);
    expect(isOpenStatus("deactivated")).toBe(false);
  });
});

describe("option stage: what the organizer sees", () => {
  test("the event flag wins: on means active, whatever the request history (none included)", () => {
    expect(optionStage(true, null)).toBe("active");
    expect(optionStage(true, "cancelled")).toBe("active");
    expect(optionStage(true, "active")).toBe("active");
  });

  test("a pending request (older quote steps included) means the agency is on it", () => {
    for (const status of PENDING_OPTION_STATUSES)
      expect(optionStage(false, status)).toBe("pending");
    expect(PENDING_OPTION_STATUSES).toEqual(["requested", "quoted", "accepted", "paid"]);
  });

  test("nothing open, or only closed requests: the option is available to request", () => {
    expect(optionStage(false, null)).toBe("available");
    for (const status of ["declined", "cancelled", "deactivated"] as const)
      expect(optionStage(false, status)).toBe("available");
  });

  test("an active request whose flag is off is never shown as working (fail closed)", () => {
    expect(optionStage(false, "active")).toBe("pending");
  });
});
