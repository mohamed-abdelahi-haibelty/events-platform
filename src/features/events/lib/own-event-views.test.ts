import { describe, expect, test } from "vitest";

import { defaultOwnEventView, ownEventListView, ownEventView } from "./own-event-views";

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

describe("ownEventListView", () => {
  const counts = { upcoming: 0, drafts: 2, past: 3 };

  test("a chosen tab is kept, with or without a search", () => {
    expect(ownEventListView({ view: "past", q: null }, counts)).toBe("past");
    expect(ownEventListView({ view: "past", q: "jazz" }, counts)).toBe("past");
  });

  test("a search without a chosen tab looks through every tab", () => {
    expect(ownEventListView({ view: null, q: "jazz" }, counts)).toBeNull();
  });

  test("without a search or a tab the list opens on the default tab", () => {
    expect(ownEventListView({ view: null, q: null }, counts)).toBe("drafts");
  });
});
