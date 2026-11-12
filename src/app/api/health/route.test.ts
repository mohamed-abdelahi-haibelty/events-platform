import { beforeEach, expect, test, vi } from "vitest";

const { getDatabaseHealth, loadDatabaseHealth } = vi.hoisted(() => ({
  getDatabaseHealth: vi.fn(),
  loadDatabaseHealth: vi.fn(),
}));
vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("@/db/health", () => {
  loadDatabaseHealth();
  return { getDatabaseHealth };
});

import { GET } from "./route";

beforeEach(() => getDatabaseHealth.mockReset());

test("default health never queries or loads the database", async () => {
  const response = await GET(new Request("http://localhost/api/health"));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ status: "ok" });
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(getDatabaseHealth).not.toHaveBeenCalled();
  expect(loadDatabaseHealth).not.toHaveBeenCalled();
});

test("explicit db=1 runs the readiness probe", async () => {
  getDatabaseHealth.mockResolvedValue(true);
  const response = await GET(new Request("http://localhost/api/health?db=1"));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ status: "ok", database: "ok" });
  expect(getDatabaseHealth).toHaveBeenCalledOnce();
});

test("failed readiness returns a generic unavailable status", async () => {
  getDatabaseHealth.mockResolvedValue(false);
  const response = await GET(new Request("http://localhost/api/health?db=1"));
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ status: "error", database: "unavailable" });
  expect(response.headers.get("Cache-Control")).toBe("no-store");
});

test.each(["0", "true", "", "1&db=1"])("rejects an invalid readiness flag: %s", async (value) => {
  const response = await GET(new Request(`http://localhost/api/health?db=${value}`));
  expect(response.status).toBe(400);
  expect(getDatabaseHealth).not.toHaveBeenCalled();
});
