import { describe, expect, test } from "vitest";

import {
  AUDIT_ENTITY_GROUPS,
  AUDIT_ENTITY_TYPES,
  auditDayRange,
  auditFilterQuery,
  auditPresets,
  ignoredAuditParams,
  parseAuditFilters,
} from "./filters";

describe("parseAuditFilters", () => {
  test("keeps valid filters and drops anything malformed", () => {
    expect(
      parseAuditFilters({
        family: "exports",
        actor: "  Admin@Example.TEST ",
        entityType: "event",
        entity: "01a2035c-d32f-70bd-96f0-8110042f53c3",
        from: "2026-11-01",
        to: "2026-11-21",
      }),
    ).toEqual({
      family: "exports",
      actor: { email: "admin@example.test" },
      entityType: "event",
      entity: "01a2035c-d32f-70bd-96f0-8110042f53c3",
      from: "2026-11-01",
      to: "2026-11-21",
    });
    expect(
      parseAuditFilters({
        family: "everything",
        entityType: "password",
        from: "yesterday",
        to: ["2026-11-01", "2026-11-02"],
      }),
    ).toEqual({});
  });

  test("a name typed as actor or item is searched by name, never dropped", () => {
    expect(parseAuditFilters({ actor: "  Ahmed ", entity: "Comedy Pod" })).toEqual({
      actor: { name: "Ahmed" },
      entityName: "Comedy Pod",
    });
  });

  test("the other (non-sensitive) actions are a filter of their own", () => {
    expect(parseAuditFilters({ family: "other" })).toEqual({ family: "other" });
  });

  test("an actor id is used as is", () => {
    expect(parseAuditFilters({ actor: "01a2035c-d32f-70bd-96f0-8110042f53c3" })).toEqual({
      actor: { id: "01a2035c-d32f-70bd-96f0-8110042f53c3" },
    });
  });

  test("swaps a reversed date range", () => {
    expect(parseAuditFilters({ from: "2026-11-21", to: "2026-11-01" })).toEqual({
      from: "2026-11-01",
      to: "2026-11-21",
    });
  });
});

describe("ignoredAuditParams", () => {
  test("names every filter that was given but could not be applied", () => {
    expect(
      ignoredAuditParams({
        family: "everything",
        actor: "a",
        entityType: "event",
        entity: "x".repeat(300),
        from: "yesterday",
        to: "2026-11-02",
      }),
    ).toEqual(["family", "actor", "entity", "from"]);
    expect(ignoredAuditParams({ actor: "Ahmed", entity: "", cursor: "abc" })).toEqual([]);
  });
});

describe("auditFilterQuery", () => {
  test("is the address form of the filters (export link, pagination)", () => {
    expect(
      auditFilterQuery({ family: "exports", actor: { email: "a@b.test" }, from: "2026-11-01" }),
    ).toEqual({ family: "exports", actor: "a@b.test", from: "2026-11-01" });
    expect(auditFilterQuery({ actor: { name: "Ahmed" }, entityName: "Comedy Pod" })).toEqual({
      actor: "Ahmed",
      entity: "Comedy Pod",
    });
  });
});

describe("auditDayRange", () => {
  test("covers whole days in the platform's time zone, the end day included", () => {
    expect(auditDayRange({ from: "2026-11-01", to: "2026-11-21" })).toEqual({
      from: new Date("2026-11-01T00:00:00Z"),
      before: new Date("2026-11-22T00:00:00Z"),
    });
    expect(auditDayRange({})).toEqual({ from: null, before: null });
  });
});

test("every item type sits in exactly one group of the filter", () => {
  expect(Object.values(AUDIT_ENTITY_GROUPS).flat().sort()).toEqual([...AUDIT_ENTITY_TYPES].sort());
});

test("ready-made periods end today in Nouakchott and include it", () => {
  expect(auditPresets(new Date("2026-03-05T00:30:00Z"))).toEqual({
    today: { from: "2026-03-05", to: "2026-03-05" },
    week: { from: "2026-02-27", to: "2026-03-05" },
    month: { from: "2026-02-04", to: "2026-03-05" },
  });
});
