import { describe, expect, test } from "vitest";

import { isQuoteValid, parseAmount, toMajorUnits, typedCurrency } from "./quote";

describe("quote amount", () => {
  test.each([
    ["15000", 1_500_000],
    ["15 000", 1_500_000],
    ["15000.5", 1_500_050],
    ["15000,50", 1_500_050],
    ["0.01", 1],
    // Dots or commas between groups of three digits are thousands.
    ["15.000", 1_500_000],
    ["15,000", 1_500_000],
    ["1.250.000", 125_000_000],
    ["15.000,50", 1_500_050],
    ["15,000.50", 1_500_050],
    ["12.345", 1_234_500],
    ["15 000 MRU", 1_500_000],
    ["200€", 20_000],
  ])("%s → %i minor units", (input, expected) => {
    expect(parseAmount(input)).toBe(expected);
  });

  test.each([
    "",
    "0",
    "0.00",
    "-5",
    "12.3456",
    "1.5.0",
    "1.000,000",
    "15 000 francs",
    "abc",
    "1e5",
    "10000000000",
  ])("%s is refused", (input) => {
    expect(parseAmount(input)).toBeNull();
  });

  test("a currency typed with the amount is read", () => {
    expect(typedCurrency("15 000 MRU")).toBe("MRU");
    expect(typedCurrency("15 000 UM")).toBe("MRU");
    expect(typedCurrency("200 €")).toBe("EUR");
    expect(typedCurrency("$40")).toBe("USD");
    expect(typedCurrency("15 000")).toBeNull();
  });

  test("minor units back to the amount shown", () => {
    expect(toMajorUnits(1_500_050)).toBe(15000.5);
  });
});

describe("quote validity", () => {
  // The agency works in Nouakchott time (UTC+0 all year).
  test("valid through the whole last day, in the agency's time zone", () => {
    expect(isQuoteValid("2026-11-20", new Date("2026-11-20T23:59:59Z"))).toBe(true);
    expect(isQuoteValid("2026-11-20", new Date("2026-11-21T00:00:00Z"))).toBe(false);
  });

  test("a quote without a validity date never expires", () => {
    expect(isQuoteValid(null, new Date("2030-01-01T00:00:00Z"))).toBe(true);
  });
});
