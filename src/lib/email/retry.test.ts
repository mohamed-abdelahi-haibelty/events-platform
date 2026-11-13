import { describe, expect, test } from "vitest";

import { EMAIL } from "../config";
import { nextAttempt } from "./retry";

const now = new Date("2026-03-01T10:00:00.000Z");
const minutesLater = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

describe("retry schedule of queued email", () => {
  test("a temporary failure is retried after 1, 5, 30 minutes and 2 hours", () => {
    expect(nextAttempt(1, "retryable", now)).toEqual({
      status: "queued",
      sendAfter: minutesLater(1),
    });
    expect(nextAttempt(2, "retryable", now)).toEqual({
      status: "queued",
      sendAfter: minutesLater(5),
    });
    expect(nextAttempt(3, "retryable", now)).toEqual({
      status: "queued",
      sendAfter: minutesLater(30),
    });
    expect(nextAttempt(4, "retryable", now)).toEqual({
      status: "queued",
      sendAfter: minutesLater(120),
    });
  });

  test("the fifth failed attempt is final", () => {
    expect(EMAIL.maxAttempts).toBe(5);
    expect(nextAttempt(5, "retryable", now)).toEqual({ status: "failed" });
    expect(nextAttempt(6, "retryable", now)).toEqual({ status: "failed" });
  });

  test("a permanent failure is never retried", () => {
    expect(nextAttempt(1, "permanent", now)).toEqual({ status: "failed" });
  });
});
