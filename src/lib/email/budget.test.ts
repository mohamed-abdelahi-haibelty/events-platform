import { describe, expect, test } from "vitest";

import { budgetCap, remainingSends } from "./budget";

const plan = { dailyLimit: 100, codeReserve: 30 };

describe("daily email budget", () => {
  test("with 5 sends left and 30 reserved for codes, queued email waits and codes go", () => {
    const usage = { ...plan, sentToday: 95 };
    expect(remainingSends("queued", usage)).toBe(0);
    expect(remainingSends("code", usage)).toBe(5);
  });

  test("queued email stops exactly where the code reserve begins", () => {
    expect(remainingSends("queued", { ...plan, sentToday: 69 })).toBe(1);
    expect(remainingSends("queued", { ...plan, sentToday: 70 })).toBe(0);
    expect(remainingSends("code", { ...plan, sentToday: 70 })).toBe(30);
  });

  test("nothing is sent once the daily limit is reached", () => {
    expect(remainingSends("code", { ...plan, sentToday: 100 })).toBe(0);
    expect(remainingSends("code", { ...plan, sentToday: 130 })).toBe(0);
    expect(remainingSends("queued", { ...plan, sentToday: 130 })).toBe(0);
  });

  test("the cap is the limit for codes and the limit minus the reserve for queued email", () => {
    expect(budgetCap("code", plan)).toBe(100);
    expect(budgetCap("queued", plan)).toBe(70);
    expect(budgetCap("queued", { dailyLimit: 20, codeReserve: 30 })).toBe(0);
  });
});
