import { describe, expect, test } from "vitest";

import { optionRequestStatus, paidOption } from "@/db/schema/options";

import {
  OPEN_OPTION_STATUSES,
  OPTION_ACTIONS,
  OPTION_STATUSES,
  PAID_OPTIONS,
  availableActions,
  isOpenStatus,
  nextStatus,
  type OptionAction,
  type OptionActor,
  type OptionStatus,
} from "./status";

/** Every allowed step: [action, from, actor, to]. Anything else is refused. */
const ALLOWED: readonly [OptionAction, OptionStatus | null, OptionActor, OptionStatus][] = [
  ["request", null, "organizer", "requested"],
  ["quote", "requested", "admin", "quoted"],
  // A new quote replaces one that expired or needed a correction.
  ["quote", "quoted", "admin", "quoted"],
  ["accept", "quoted", "organizer", "accepted"],
  ["decline", "quoted", "organizer", "declined"],
  ["record_payment", "accepted", "admin", "paid"],
  ["activate", "paid", "admin", "active"],
  ["deactivate", "active", "admin", "deactivated"],
  ...(["requested", "quoted", "accepted", "paid"] as const).flatMap((from) =>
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
    // 8 actions × 9 starting points × 2 actors, minus the allowed steps.
    expect(refused).toBe(OPTION_ACTIONS.length * FROM.length * ACTORS.length - ALLOWED.length);
  });

  test("an organizer can never quote, record a payment, activate or deactivate", () => {
    for (const from of FROM)
      for (const action of ["quote", "record_payment", "activate", "deactivate"] as const)
        expect(nextStatus(from, action, "organizer")).toBeNull();
  });

  test("an administrator never requests, accepts or declines for the organizer", () => {
    for (const from of FROM)
      for (const action of ["request", "accept", "decline"] as const)
        expect(nextStatus(from, action, "admin")).toBeNull();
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
    expect(availableActions("quoted", "organizer")).toEqual(["accept", "decline", "cancel"]);
    expect(availableActions("quoted", "admin")).toEqual(["quote", "cancel"]);
    expect(availableActions("accepted", "admin")).toEqual(["record_payment", "cancel"]);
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
