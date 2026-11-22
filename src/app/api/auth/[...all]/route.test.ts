import { beforeEach, expect, test, vi } from "vitest";
import { GET } from "./route";

const check = vi.hoisted(() => ({ requireUser: vi.fn(), readSession: vi.fn() }));
vi.mock("@/lib/authz", () => ({ requireUser: check.requireUser }));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("better-auth/next-js", () => ({
  toNextJsHandler: () => ({ GET: check.readSession }),
}));

beforeEach(() => vi.resetAllMocks());

test("the session endpoint does not return suspended accounts from the cookie cache", async () => {
  check.requireUser.mockResolvedValue({ ok: false, code: "ACCOUNT_SUSPENDED" });
  check.readSession.mockReturnValue(Response.json({ session: { id: "stale" } }));
  const response = await GET(new Request("http://localhost/api/auth/get-session"));
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await response.json()).toBeNull();
  expect(check.readSession).not.toHaveBeenCalled();
});

test("the session endpoint still delegates for an authorized account", async () => {
  check.requireUser.mockResolvedValue({ ok: true, value: { userId: "fixture" } });
  check.readSession.mockReturnValue(Response.json({ session: { id: "live" } }));
  const response = await GET(new Request("http://localhost/api/auth/get-session"));
  expect(await response.json()).toEqual({ session: { id: "live" } });
  expect(check.requireUser).toHaveBeenCalledOnce();
});
