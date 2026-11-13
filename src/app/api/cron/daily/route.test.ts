import { expect, test, vi } from "vitest";

const { loadDailyCron, runDailyCron } = vi.hoisted(() => ({
  loadDailyCron: vi.fn(),
  runDailyCron: vi.fn(async () => ({ ok: true, steps: [] })),
}));
vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("@/lib/cron/daily", () => {
  loadDailyCron();
  return { runDailyCron };
});
vi.stubEnv("CRON_SECRET", "unit-test-cron-secret");

const { GET } = await import("./route");

test("a refused call never loads the cron job or the database client", async () => {
  const response = await GET(new Request("http://localhost/api/cron/daily"));
  expect(response.status).toBe(401);
  expect(loadDailyCron).not.toHaveBeenCalled();
  expect(runDailyCron).not.toHaveBeenCalled();
});

test("an authorised call runs the daily job", async () => {
  const response = await GET(
    new Request("http://localhost/api/cron/daily", {
      headers: { authorization: "Bearer unit-test-cron-secret" },
    }),
  );
  expect(response.status).toBe(200);
  expect(runDailyCron).toHaveBeenCalledOnce();
});
