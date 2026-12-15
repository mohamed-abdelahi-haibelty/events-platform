import { beforeEach, describe, expect, test, vi } from "vitest";

const getRegisteredCount = vi.fn();
const reportError = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("../../queries", () => ({ getRegisteredCount }));
vi.mock("@/lib/errors/report", () => ({ reportError }));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string, values: { count: number }) => `${key}:${values.count}`,
}));

const { RegisteredCount } = await import("./registered-count");

beforeEach(() => vi.clearAllMocks());

describe("registered-count widget", () => {
  test("shows the count", async () => {
    getRegisteredCount.mockResolvedValue(7);
    const element = await RegisteredCount({ eventId: "e1" });
    expect(JSON.stringify(element)).toContain("registered:7");
  });

  test("a small number is not announced", async () => {
    getRegisteredCount.mockResolvedValue(4);
    await expect(RegisteredCount({ eventId: "e1" })).resolves.toBeNull();
  });

  test("a failing read hides the widget and is reported, without throwing", async () => {
    const failure = new Error("database unavailable");
    getRegisteredCount.mockRejectedValue(failure);
    await expect(RegisteredCount({ eventId: "e1" })).resolves.toBeNull();
    expect(reportError).toHaveBeenCalledWith(failure, { boundary: "segment" });
  });

  test("an event that is no longer public shows nothing", async () => {
    getRegisteredCount.mockResolvedValue(null);
    await expect(RegisteredCount({ eventId: "e1" })).resolves.toBeNull();
  });
});
