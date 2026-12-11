import { describe, expect, it } from "vitest";

import {
  activeFilterChips,
  avatarToneIndex,
  contactLinks,
  pageNavigation,
} from "./registrant-display";

describe("contactLinks", () => {
  it("calls and opens WhatsApp for an international number, spaces removed", () => {
    expect(contactLinks({ phone: "+222 36 00-00 03" })).toEqual({
      tel: "tel:+22236000003",
      whatsapp: "https://wa.me/22236000003",
      mailto: null,
    });
  });

  it("calls a number without a country code but cannot open WhatsApp for it", () => {
    expect(contactLinks({ phone: "36000003" })).toEqual({
      tel: "tel:36000003",
      whatsapp: null,
      mailto: null,
    });
  });

  it("offers nothing for a missing or malformed number", () => {
    expect(contactLinks({ phone: "call me" })).toEqual({ tel: null, whatsapp: null, mailto: null });
    expect(contactLinks({ phone: "12" }).tel).toBeNull();
    expect(contactLinks({})).toEqual({ tel: null, whatsapp: null, mailto: null });
  });

  it("writes to a plausible email address only", () => {
    expect(contactLinks({ email: "awa@example.mr" }).mailto).toBe("mailto:awa@example.mr");
    expect(contactLinks({ email: "not an email" }).mailto).toBeNull();
    expect(contactLinks({ email: "a@b.mr?cc=x@y.mr" }).mailto).toBeNull();
  });
});

describe("avatarToneIndex", () => {
  const ids = [
    "0b9f6f3e-4c1a-4b8e-9d2a-1f3c5e7a9b0d",
    "7d2c4e6f-8a0b-4c1d-9e2f-3a4b5c6d7e8f",
    "f1e2d3c4-b5a6-4978-8a9b-0c1d2e3f4a5b",
  ];

  it("gives a person the same tone wherever their row appears", () => {
    for (const id of ids) expect(avatarToneIndex(id, 3)).toBe(avatarToneIndex(id, 3));
  });

  it("stays within the tones", () => {
    for (const id of ids) {
      const index = avatarToneIndex(id, 3);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(3);
    }
  });
});

describe("activeFilterChips", () => {
  it("lists the sheet's filters in the sheet's order, each with the keys it removes", () => {
    expect(
      activeFilterChips({
        q: "awa",
        status: "confirmed",
        option: "b0000000-0000-4000-8000-000000000002",
        question: "a0000000-0000-4000-8000-000000000001",
        to: "2026-12-20",
        from: "2026-12-01",
        source: "walk_in",
      }),
    ).toEqual([
      { kind: "source", remove: ["source"] },
      { kind: "from", remove: ["from"] },
      { kind: "to", remove: ["to"] },
      { kind: "answer", remove: ["question", "option"] },
      { kind: "search", remove: ["q"] },
    ]);
  });

  it("leaves the status out: its own chips show it", () => {
    expect(activeFilterChips({ status: "cancelled" })).toEqual([]);
  });
});

describe("pageNavigation", () => {
  const before = { at: "2026-12-01T10:00:00.000000Z", id: "a0000000-0000-4000-8000-000000000001" };
  const after = { at: "2026-11-30T10:00:00.000000Z", id: "a0000000-0000-4000-8000-000000000002" };

  it("offers only the next page on the first page", () => {
    expect(pageNavigation({ page: 1, previous: null, next: after })).toEqual({
      start: false,
      previous: null,
      next: { page: 2, cursor: after },
    });
  });

  it("goes back to the start from the second page, without a cursor", () => {
    expect(pageNavigation({ page: 2, previous: before, next: null })).toEqual({
      start: false,
      previous: { page: 1 },
      next: null,
    });
  });

  it("goes back one page further on, and offers the start", () => {
    expect(pageNavigation({ page: 4, previous: before, next: after })).toEqual({
      start: true,
      previous: { page: 3, before },
      next: { page: 5, cursor: after },
    });
  });

  it("treats a page with nothing before it as the first, whatever its number says", () => {
    expect(pageNavigation({ page: 3, previous: null, next: after })).toEqual({
      start: false,
      previous: null,
      next: { page: 2, cursor: after },
    });
  });
});
