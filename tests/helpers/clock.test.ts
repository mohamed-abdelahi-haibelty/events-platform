import { expect, test } from "vitest";

import { useFixedClock } from "./clock";

test("the fixed clock makes Date deterministic", () => {
  const now = new Date("2026-03-04T12:30:00.000Z");
  const restoreClock = useFixedClock(now);
  try {
    expect(new Date()).toEqual(now);
    expect(Date.now()).toBe(now.getTime());
  } finally {
    restoreClock();
  }
});
