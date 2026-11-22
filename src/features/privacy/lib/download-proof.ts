import { createHmac, timingSafeEqual } from "node:crypto";

/** The cookie that carries the proof, sent only to the download route. */
export const DOWNLOAD_PROOF_COOKIE = "hec.privacy_download";
export const DOWNLOAD_PROOF_PATH = "/api/privacy/export";

function signature(userId: string, expires: number, secret: string) {
  return createHmac("sha256", secret)
    .update(`privacy-download:${userId}:${expires}`)
    .digest("base64url");
}

/**
 * Proof that `userId` entered a fresh email code: valid `seconds` from `now`. The
 * download route accepts it only with a session of the same account.
 */
export function signDownloadProof(userId: string, now: Date, seconds: number, secret: string) {
  const expires = Math.floor(now.getTime() / 1000) + seconds;
  return `${userId}.${expires}.${signature(userId, expires, secret)}`;
}

export function verifyDownloadProof(
  proof: string | undefined,
  userId: string,
  now: Date,
  secret: string,
): boolean {
  const [id, rawExpires, given, ...rest] = (proof ?? "").split(".");
  if (!id || !rawExpires || !given || rest.length > 0 || id !== userId) return false;
  const expires = Number(rawExpires);
  if (!Number.isInteger(expires) || expires * 1000 < now.getTime()) return false;
  const expected = Buffer.from(signature(id, expires, secret));
  const actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
