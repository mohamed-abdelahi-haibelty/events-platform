import { expect, it } from "vitest";
import { readLighthouseServerResponse } from "./lighthouse-metrics";

it("reads the observed server response time of the document request", () => {
  expect(
    readLighthouseServerResponse({
      id: "server-response-time",
      score: 1,
      numericValue: 3,
      numericUnit: "millisecond",
    }),
  ).toBe(3);
});

it("rejects a missing or invalid server response time instead of passing the budget", () => {
  for (const audit of [undefined, {}, { numericValue: -1 }, { numericValue: "3" }, { score: null }])
    expect(() => readLighthouseServerResponse(audit)).toThrow();
});
