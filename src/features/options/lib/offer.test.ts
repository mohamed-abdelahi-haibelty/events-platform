import { describe, expect, test } from "vitest";

import { dueReminders, pickOffer } from "./offer";

const stages = (qr_scan: string, custom_card: string) =>
  ({ qr_scan, custom_card }) as Parameters<typeof pickOffer>[1];

describe("pickOffer", () => {
  test("offers the QR option first wherever it is still available", () => {
    for (const context of [
      "overview",
      "draft",
      "checkin",
      "registrants",
      "report",
      "dashboard",
    ] as const)
      expect(pickOffer(context, stages("available", "available"), true)).toEqual({
        option: "qr_scan",
        stage: "available",
      });
  });

  test("offers the custom card next, only where the card is the subject", () => {
    expect(pickOffer("overview", stages("active", "available"), true)).toEqual({
      option: "custom_card",
      stage: "available",
    });
    expect(pickOffer("registrants", stages("pending", "available"), true)?.option).toBe(
      "custom_card",
    );
    expect(pickOffer("checkin", stages("active", "available"), true)).toBeNull();
    expect(pickOffer("report", stages("active", "available"), true)).toBeNull();
    expect(pickOffer("dashboard", stages("active", "available"), true)).toBeNull();
  });

  test("shows a request in progress on the event's own pages only", () => {
    expect(pickOffer("overview", stages("pending", "active"), true)).toEqual({
      option: "qr_scan",
      stage: "pending",
    });
    expect(pickOffer("draft", stages("active", "pending"), true)).toEqual({
      option: "custom_card",
      stage: "pending",
    });
    expect(pickOffer("checkin", stages("pending", "available"), true)).toBeNull();
    expect(pickOffer("dashboard", stages("pending", "available"), true)).toBeNull();
  });

  test("offers nothing once both options work, or when the event cannot use them", () => {
    expect(pickOffer("overview", stages("active", "active"), true)).toBeNull();
    expect(pickOffer("overview", stages("available", "available"), false)).toBeNull();
  });
});

describe("dueReminders", () => {
  const rules = { early: [5, 10], late: [1, 3], crowd: 50 } as const;

  test("sends the early reminder from ten days to five days ahead", () => {
    expect(dueReminders(11, 0, rules)).toEqual([]);
    expect(dueReminders(10, 0, rules)).toEqual(["early"]);
    expect(dueReminders(5, 0, rules)).toEqual(["early"]);
    expect(dueReminders(4, 0, rules)).toEqual([]);
  });

  test("sends the last reminder in the final three days, never on the day", () => {
    expect(dueReminders(3, 0, rules)).toEqual(["late"]);
    expect(dueReminders(1, 0, rules)).toEqual(["late"]);
    expect(dueReminders(0, 0, rules)).toEqual([]);
    expect(dueReminders(-2, 500, rules)).toEqual([]);
  });

  test("adds the crowd reminder once enough people registered", () => {
    expect(dueReminders(20, 49, rules)).toEqual([]);
    expect(dueReminders(20, 50, rules)).toEqual(["crowd"]);
    expect(dueReminders(2, 80, rules)).toEqual(["late", "crowd"]);
  });
});
