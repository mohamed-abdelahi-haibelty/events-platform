import { describe, expect, test } from "vitest";

import { getEventCta, type CtaEvent } from "./event-cta";

const NOW = new Date("2026-11-14T12:00:00Z");
const BASE: CtaEvent = {
  status: "published",
  startsAt: new Date("2026-11-20T21:00:00Z"),
  endsAt: new Date("2026-11-20T23:00:00Z"),
  registrationOpensAt: null,
  registrationClosesAt: null,
  capacity: null,
  registeredCount: 0,
  ctaMode: "register",
  ctaUrl: null,
  contact: { email: null, phone: null },
};
const event = (patch: Partial<CtaEvent>): CtaEvent => ({ ...BASE, ...patch });

describe("call to action for each registration state", () => {
  test("open: register, closing at the start when no closing date is set", () => {
    expect(getEventCta(BASE, NOW)).toEqual({ kind: "register", closesAt: BASE.startsAt });
    const closesAt = new Date("2026-11-19T23:59:00Z");
    expect(getEventCta(event({ registrationClosesAt: closesAt }), NOW)).toEqual({
      kind: "register",
      closesAt,
    });
  });

  test("not open yet: says when it opens", () => {
    const opensAt = new Date("2026-11-16T08:00:00Z");
    expect(getEventCta(event({ registrationOpensAt: opensAt }), NOW)).toEqual({
      kind: "not_open",
      opensAt,
    });
  });

  test("closed: says since when", () => {
    const closesAt = new Date("2026-11-13T23:59:00Z");
    expect(getEventCta(event({ registrationClosesAt: closesAt }), NOW)).toEqual({
      kind: "closed",
      closedAt: closesAt,
    });
  });

  test("full", () => {
    expect(getEventCta(event({ capacity: 10, registeredCount: 10 }), NOW)).toEqual({
      kind: "full",
    });
  });

  test("past wins over every mode once the event has ended", () => {
    const ended = {
      endsAt: new Date("2026-11-13T23:00:00Z"),
      startsAt: new Date("2026-11-13T20:00:00Z"),
    };
    for (const ctaMode of ["register", "external_link", "contact", "none"] as const)
      expect(getEventCta(event({ ...ended, ctaMode, ctaUrl: "https://example.org" }), NOW)).toEqual(
        { kind: "past" },
      );
  });

  test("cancelled wins over everything, even past", () => {
    expect(getEventCta(event({ status: "cancelled" }), NOW)).toEqual({ kind: "cancelled" });
    expect(
      getEventCta(event({ status: "cancelled", endsAt: new Date("2026-11-01T00:00:00Z") }), NOW),
    ).toEqual({ kind: "cancelled" });
  });

  test("an event that is not public has no call to action", () => {
    for (const status of ["draft", "submitted", "rejected", "archived"] as const)
      expect(getEventCta(event({ status }), NOW)).toEqual({ kind: "none" });
  });
});

describe("call to action for each mode", () => {
  test("external link: only an https address becomes a button", () => {
    expect(
      getEventCta(
        event({ ctaMode: "external_link", ctaUrl: "https://tickets.example.org/x" }),
        NOW,
      ),
    ).toEqual({ kind: "external", url: "https://tickets.example.org/x" });
    for (const ctaUrl of ["http://tickets.example.org", "javascript:alert(1)", "not a url", null])
      expect(getEventCta(event({ ctaMode: "external_link", ctaUrl }), NOW)).toEqual({
        kind: "none",
      });
  });

  test("external link ignores the registration window and capacity", () => {
    expect(
      getEventCta(
        event({
          ctaMode: "external_link",
          ctaUrl: "https://example.org",
          capacity: 1,
          registeredCount: 1,
        }),
        NOW,
      ),
    ).toEqual({ kind: "external", url: "https://example.org" });
  });

  test("contact: the organizer's public email or phone, else nothing", () => {
    expect(
      getEventCta(event({ ctaMode: "contact", contact: { email: "a@b.mr", phone: null } }), NOW),
    ).toEqual({ kind: "contact", email: "a@b.mr", phone: null });
    expect(
      getEventCta(
        event({ ctaMode: "contact", contact: { email: null, phone: "+22222000000" } }),
        NOW,
      ),
    ).toEqual({ kind: "contact", email: null, phone: "+22222000000" });
    expect(getEventCta(event({ ctaMode: "contact" }), NOW)).toEqual({ kind: "none" });
  });

  test("none", () => {
    expect(getEventCta(event({ ctaMode: "none" }), NOW)).toEqual({ kind: "none" });
  });

  test("registration states apply to the register mode only", () => {
    const closed = { registrationClosesAt: new Date("2026-11-13T00:00:00Z") };
    expect(getEventCta(event({ ...closed, ctaMode: "none" }), NOW)).toEqual({ kind: "none" });
    expect(
      getEventCta(
        event({ ...closed, ctaMode: "contact", contact: { email: "a@b.mr", phone: null } }),
        NOW,
      ),
    ).toEqual({ kind: "contact", email: "a@b.mr", phone: null });
  });
});
