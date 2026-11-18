import { describe, expect, it } from "vitest";

import { signOptOutToken, verifyOptOutToken } from "./reminder-opt-out";

const SECRET = "unit-reminder-opt-out-secret-32-chars!";
const NOW = new Date("2026-12-01T07:00:00Z");
const link = {
  userId: "user_a",
  locale: "ar" as const,
  nonce: "n0nce-n0nce-n0nce",
  expiresAt: new Date("2027-01-30T07:00:00Z"),
};

describe("reminder opt-out token", () => {
  it("round-trips the user, locale, nonce and expiry", () => {
    const token = signOptOutToken(link, SECRET);
    expect(verifyOptOutToken(token, SECRET, NOW)).toEqual(link);
  });

  it("rejects a token signed with another secret (forged)", () => {
    expect(
      verifyOptOutToken(signOptOutToken(link, "another-secret-of-32-characters!!"), SECRET, NOW),
    ).toBeNull();
  });

  it("rejects a token whose payload was changed to another user", () => {
    const token = signOptOutToken(link, SECRET);
    const [, signature] = token.split(".");
    const other = Buffer.from(
      JSON.stringify({ u: "user_b", l: "ar", n: link.nonce, e: link.expiresAt.getTime() / 1000 }),
    ).toString("base64url");
    expect(verifyOptOutToken(`${other}.${signature}`, SECRET, NOW)).toBeNull();
  });

  it("rejects an expired token and malformed input", () => {
    const token = signOptOutToken(link, SECRET);
    expect(verifyOptOutToken(token, SECRET, new Date("2027-01-30T07:00:01Z"))).toBeNull();
    for (const bad of ["", "abc", "a.b.c", `${token}x`, token.replace(".", "")]) {
      expect(verifyOptOutToken(bad, SECRET, NOW)).toBeNull();
    }
  });
});
