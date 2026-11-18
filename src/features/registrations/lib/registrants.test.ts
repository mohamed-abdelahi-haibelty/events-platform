import { describe, expect, test } from "vitest";

import {
  auditFilters,
  buildRegistrantColumns,
  cellText,
  choiceFilterOptions,
  filtersToQuery,
  isListLive,
  parseRegistrantFilters,
  rowCountBucket,
  type CellContext,
  type RegistrantRow,
} from "./registrants";
import type { CustomQuestion, EventQuestion } from "./questions";

const Q1 = "0196a000-0000-7000-8000-000000000001";
const Q2 = "0196a000-0000-7000-8000-000000000002";
const Q3 = "0196a000-0000-7000-8000-000000000003";
const OPT_A = "0196a000-0000-7000-8000-00000000000a";
const OPT_B = "0196a000-0000-7000-8000-00000000000b";

const custom = (id: string, overrides: Partial<CustomQuestion> = {}): CustomQuestion => ({
  id,
  kind: "short_text",
  label: { fr: `Question ${id.slice(-1)}` },
  helpText: {},
  options: [],
  isRequired: false,
  archived: false,
  ...overrides,
});

const questions: EventQuestion[] = [
  { id: "0196a000-0000-7000-8000-0000000000f1", kind: "profile", profileField: "phone" },
  custom(Q1, {
    kind: "multiple_choice",
    label: { fr: "Langues", ar: "اللغات" },
    options: [
      { id: OPT_A, label: { fr: "Anglais", ar: "الإنجليزية" } },
      { id: OPT_B, label: { fr: "Arabe" } },
    ],
  }),
  custom(Q2, { archived: true }),
  custom(Q3, { archived: true }),
  { id: "0196a000-0000-7000-8000-0000000000f2", kind: "profile", profileField: "city" },
];

describe("filters", () => {
  test("valid values are kept, anything malformed is ignored", () => {
    expect(
      parseRegistrantFilters({
        status: "cancelled",
        source: "nope",
        from: "2026-11-20",
        to: "not-a-date",
        q: ["  Aïcha ", "ignored"],
        cursor: "x",
      }),
    ).toEqual({ status: "cancelled", from: "2026-11-20", q: "Aïcha" });
  });

  test("a reversed date range is swapped; a choice filter needs its question and option", () => {
    expect(parseRegistrantFilters({ from: "2026-11-20", to: "2026-11-01", option: OPT_A })).toEqual(
      { from: "2026-11-01", to: "2026-11-20" },
    );
    expect(parseRegistrantFilters({ question: Q1, option: OPT_A })).toMatchObject({
      question: Q1,
      option: OPT_A,
    });
  });

  test("the query string round-trips and the audit keeps no search text", () => {
    const filters = parseRegistrantFilters({
      status: "confirmed",
      q: "+222",
      question: Q1,
      option: OPT_A,
    });
    expect(parseRegistrantFilters(filtersToQuery(filters))).toEqual(filters);
    expect(auditFilters(filters)).toEqual({
      status: "confirmed",
      question: Q1,
      option: OPT_A,
      search: true,
    });
    expect(JSON.stringify(auditFilters(filters))).not.toContain("222");
  });
});

describe("columns", () => {
  test("fixed columns, then profile fields and questions in the event's order", () => {
    const keys = buildRegistrantColumns(questions, new Set([Q2])).map((column) => column.key);
    expect(keys).toEqual([
      "name",
      "registered_at",
      "status",
      "source",
      "check_in",
      "profile:phone",
      "profile:city",
      `question:${Q1}`,
      `question:${Q2}`,
    ]);
  });

  test("an archived question keeps its column only while someone answered it", () => {
    const keys = (answered: string[]) =>
      buildRegistrantColumns(questions, new Set(answered)).map((column) => column.key);
    expect(keys([])).not.toContain(`question:${Q2}`);
    expect(keys([Q3])).toContain(`question:${Q3}`);
  });

  test("choice questions are offered as filters with their options in the reader's language", () => {
    const columns = buildRegistrantColumns(questions, new Set());
    expect(choiceFilterOptions(columns, "ar", "fr")).toEqual([
      {
        id: Q1,
        label: "اللغات",
        options: [
          { id: OPT_A, label: "الإنجليزية" },
          { id: OPT_B, label: "Arabe" },
        ],
      },
    ]);
  });
});

describe("cells", () => {
  const context: CellContext = {
    locale: "fr",
    contentLocale: "fr",
    timeZone: "Africa/Nouakchott",
    labels: {
      status: { confirmed: "Confirmé", cancelled: "Annulé" },
      source: { online: "En ligne", walk_in: "Sur place" },
      checkInPending: "—",
    },
  };
  const row: RegistrantRow = {
    id: "0196a000-0000-7000-8000-0000000000aa",
    status: "confirmed",
    source: "online",
    sharedProfile: {
      first_name: "Aïcha",
      last_name: "Mint Ahmed",
      phone: "+22236000000",
      city: "c1",
    },
    answers: { [Q1]: [OPT_A, OPT_B, "removed-option"], [Q2]: "Oui" },
    cityName: "Nouakchott",
    createdAt: new Date("2026-11-10T23:30:00Z"),
    cancelledAt: null,
    consentedAt: new Date("2026-11-10T23:30:00Z"),
    consentPolicyVersion: "2026-11-01",
  };
  const columns = buildRegistrantColumns(questions, new Set([Q2]));
  const cells = Object.fromEntries(
    columns.map((column) => [column.key, cellText(row, column, context)]),
  );

  test("every column reads from the snapshot, answers and status", () => {
    expect(cells).toEqual({
      name: "Aïcha Mint Ahmed",
      registered_at: "2026-11-10 23:30",
      status: "Confirmé",
      source: "En ligne",
      check_in: "—",
      "profile:phone": "+22236000000",
      "profile:city": "Nouakchott",
      [`question:${Q1}`]: "Anglais, Arabe",
      [`question:${Q2}`]: "Oui",
    });
  });

  test("dates are in the event's time zone; a field not shared is empty", () => {
    const later = cellText(
      { ...row, sharedProfile: { first_name: "A", last_name: "B" } },
      { key: "profile:phone", kind: "profile", field: "phone" },
      context,
    );
    expect(later).toBe("");
    expect(
      cellText(
        row,
        { key: "registered_at", kind: "fixed" },
        { ...context, timeZone: "Asia/Riyadh" },
      ),
    ).toBe("2026-11-11 02:30");
  });
});

test("analytics row-count buckets", () => {
  expect([0, 1, 50, 51, 500, 501, 5000, 5001].map(rowCountBucket)).toEqual([
    "0",
    "1-50",
    "1-50",
    "51-500",
    "51-500",
    "501-5000",
    "501-5000",
    "5001+",
  ]);
});

describe("live window", () => {
  const event = {
    status: "published",
    registrationOpensAt: new Date("2026-11-01T00:00Z"),
    publishedAt: new Date("2026-10-20T00:00Z"),
    endsAt: new Date("2026-11-20T18:00Z"),
  };
  test("polls from the opening of registration to the end of the event", () => {
    expect(isListLive(event, new Date("2026-10-31T23:59Z"))).toBe(false);
    expect(isListLive(event, new Date("2026-11-01T00:00Z"))).toBe(true);
    expect(isListLive(event, new Date("2026-11-20T18:00Z"))).toBe(true);
    expect(isListLive(event, new Date("2026-11-20T18:01Z"))).toBe(false);
  });
  test("without an opening date, from publication; never once cancelled", () => {
    const open = { ...event, registrationOpensAt: null };
    expect(isListLive(open, new Date("2026-10-21T00:00Z"))).toBe(true);
    expect(isListLive({ ...open, status: "cancelled" }, new Date("2026-10-21T00:00Z"))).toBe(false);
  });
});
