import { getRedirectUrl, getRewrittenUrl } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { describe, expect, test, vi } from "vitest";

import type * as Env from "@/lib/env";
import { LAUNCH_ACCESS_COOKIE, launchAccessToken } from "@/lib/launch-gate";
import { SESSION_HEADER } from "@/lib/pwa/protocol";

const KEY = "launch-key-".padEnd(40, "x");
const ORIGIN = "https://events.example";

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof Env>();
  return { ...actual, serverEnv: { ...actual.serverEnv, LAUNCH_ACCESS_KEY: KEY } };
});

const { default: proxy } = await import("./proxy");

function request(path: string, headers: Record<string, string> = {}) {
  return proxy(new NextRequest(`${ORIGIN}${path}`, { headers }));
}

describe("launch gate in the proxy", () => {
  test("a visitor without access sees the coming-soon page at the same address", async () => {
    const response = await request("/fr/evenements");
    expect(getRewrittenUrl(response)).toBe(`${ORIGIN}/fr/coming-soon`);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-robots-tag")).toContain("noindex");
    expect(response.headers.get(SESSION_HEADER)).toBe("1");
  });

  test("the coming-soon page follows the stored language at the root", async () => {
    expect(getRewrittenUrl(await request("/", { cookie: "NEXT_LOCALE=ar" }))).toBe(
      `${ORIGIN}/ar/coming-soon`,
    );
  });

  test("the access link stores the device cookie and removes the key from the address", async () => {
    const response = await request(`/fr?access=${KEY}&tab=past`);
    expect(getRedirectUrl(response)).toBe(`${ORIGIN}/fr?tab=past`);
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`${LAUNCH_ACCESS_COOKIE}=${await launchAccessToken(KEY)}`);
    expect(cookie).not.toContain(KEY);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
  });

  test("a wrong access link changes nothing", async () => {
    const response = await request("/fr?access=guess");
    expect(getRewrittenUrl(response)).toBe(`${ORIGIN}/fr/coming-soon`);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  test("a device with the cookie uses the real site", async () => {
    const cookie = `${LAUNCH_ACCESS_COOKIE}=${await launchAccessToken(KEY)}`;
    const response = await request("/fr", { cookie });
    expect(getRewrittenUrl(response) ?? "").not.toContain("coming-soon");
    expect(response.headers.get(SESSION_HEADER)).toBeNull();
  });
});
