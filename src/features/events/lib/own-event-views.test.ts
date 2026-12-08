import { describe, expect, test } from "vitest";

import { defaultOwnEventView, ownEventView } from "./own-event-views";

const now = new Date("2026-12-08T12:00:00Z");
const later = new Date("2026-12-20T12:00:00Z");
const earlier = new Date("2026-12-01T12:00:00Z");

describe("ownEventView", () => {
  test("events not yet published are drafts, whatever their date", () => {
    for (const status of ["draft", "submitted", "rejected"] as const) {
      expect(ownEventView(status, later, now)).toBe("drafts");
      expect(ownEventView(status, earlier, now)).toBe("drafts");
    }
  });

  test("published and cancelled events are upcoming until they end, then past", () => {
    expect(ownEventView("published", later, now)).toBe("upcoming");
    expect(ownEventView("cancelled", later, now)).toBe("upcoming");
    expect(ownEventView("published", now, now)).toBe("upcoming");
    expect(ownEventView("published", earlier, now)).toBe("past");
    expect(ownEventView("cancelled", earlier, now)).toBe("past");
  });

  test("archived events are past", () => {
    expect(ownEventView("archived", later, now)).toBe("past");
  });
});

describe("defaultOwnEventView", () => {
  test("opens on upcoming events, else drafts, else past ones", () => {
    expect(defaultOwnEventView({ upcoming: 2, drafts: 1, past: 4 })).toBe("upcoming");
    expect(defaultOwnEventView({ upcoming: 0, drafts: 1, past: 4 })).toBe("drafts");
    expect(defaultOwnEventView({ upcoming: 0, drafts: 0, past: 4 })).toBe("past");
    expect(defaultOwnEventView({ upcoming: 0, drafts: 0, past: 0 })).toBe("upcoming");
  });
});
