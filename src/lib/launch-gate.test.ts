import { createHash } from "node:crypto";

import { describe, expect, test } from "vitest";

import {
  LAUNCH_ACCESS_DIGEST_PREFIX,
  comingSoonLocale,
  decideLaunchGate,
  launchAccessToken,
} from "./launch-gate";

const KEY = "k".repeat(40);

describe("launchAccessToken", () => {
  test("is a stable digest that never contains the key itself", async () => {
    const token = await launchAccessToken(KEY);
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(token).not.toContain(KEY);
    expect(await launchAccessToken(KEY)).toBe(token);
    expect(await launchAccessToken(`${KEY}x`)).not.toBe(token);
  });

  test("matches the Node digest the deployment smoke tests send", async () => {
    const node = createHash("sha256").update(`${LAUNCH_ACCESS_DIGEST_PREFIX}${KEY}`).digest("hex");
    expect(await launchAccessToken(KEY)).toBe(node);
  });
});

describe("decideLaunchGate", () => {
  test("without a configured key the site is open to everyone", async () => {
    expect(await decideLaunchGate({ key: undefined })).toEqual({ kind: "open" });
  });

  test("the access link grants a cookie holding the digest", async () => {
    expect(await decideLaunchGate({ key: KEY, param: KEY })).toEqual({
      kind: "grant",
      token: await launchAccessToken(KEY),
    });
  });

  test("a valid cookie opens the site", async () => {
    const cookie = await launchAccessToken(KEY);
    expect(await decideLaunchGate({ key: KEY, cookie })).toEqual({ kind: "open" });
  });

  test.each([
    { case: "no cookie and no link", input: {} },
    { case: "a wrong link", input: { param: "guess" } },
    { case: "the raw key as the cookie", input: { cookie: KEY } },
    { case: "a stale cookie from an older key", input: { cookie: "a".repeat(64) } },
  ])("everyone else sees the coming-soon page: $case", async ({ input }) => {
    expect(await decideLaunchGate({ key: KEY, ...input })).toEqual({ kind: "closed" });
  });
});

describe("comingSoonLocale", () => {
  test("the address locale wins", () => {
    expect(comingSoonLocale("/ar/events", "en")).toBe("ar");
  });

  test("then the stored language choice", () => {
    expect(comingSoonLocale("/", "en")).toBe("en");
  });

  test("otherwise the default locale", () => {
    expect(comingSoonLocale("/evenements", undefined)).toBe("fr");
    expect(comingSoonLocale("/", "de")).toBe("fr");
  });
});
