import { describe, expect, test } from "vitest";

import { signDownloadProof, verifyDownloadProof } from "./download-proof";

const secret = "unit-test-secret-at-least-32-characters!";
const userId = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
const now = new Date("2026-11-22T10:00:00Z");

describe("download proof", () => {
  test("a fresh proof opens the download for its own account only", () => {
    const proof = signDownloadProof(userId, now, 600, secret);
    expect(verifyDownloadProof(proof, userId, now, secret)).toBe(true);
    expect(verifyDownloadProof(proof, "0193a1b2-c3d4-7e5f-8a9b-ffffffffffff", now, secret)).toBe(
      false,
    );
  });

  test("it expires, and a tampered or foreign-key proof is refused", () => {
    const proof = signDownloadProof(userId, now, 600, secret);
    expect(verifyDownloadProof(proof, userId, new Date("2026-11-22T10:10:01Z"), secret)).toBe(
      false,
    );
    const [id, , signature] = proof.split(".");
    expect(verifyDownloadProof(`${id}.9999999999.${signature}`, userId, now, secret)).toBe(false);
    expect(verifyDownloadProof(proof, userId, now, "another-secret-of-thirty-two-chars!!")).toBe(
      false,
    );
    expect(verifyDownloadProof("", userId, now, secret)).toBe(false);
    expect(verifyDownloadProof(undefined, userId, now, secret)).toBe(false);
  });
});
