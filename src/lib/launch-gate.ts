import { DEFAULT_LOCALE, LOCALES, type Locale } from "./config";

/**
 * Pre-launch gate. While `LAUNCH_ACCESS_KEY` is set, visitors see the coming-soon page;
 * opening any page with `?access=<key>` once stores a cookie that opens the real site on
 * that device. The cookie holds a digest, never the key. Removing the variable (and
 * redeploying) opens the site to everyone; changing it signs every device out.
 */
export const LAUNCH_ACCESS_PARAM = "access";
export const LAUNCH_ACCESS_COOKIE = "hec-launch-access";
export const LAUNCH_ACCESS_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
export const COMING_SOON_PATH = "/coming-soon";
/** Domain separation for the cookie digest; the smoke tests compute the same digest. */
export const LAUNCH_ACCESS_DIGEST_PREFIX = "hec-launch-access:";

export type LaunchGateDecision =
  { kind: "open" } | { kind: "grant"; token: string } | { kind: "closed" };

export async function launchAccessToken(key: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${LAUNCH_ACCESS_DIGEST_PREFIX}${key}`),
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Compares two digests of equal length without stopping at the first difference. */
function sameDigest(a: string, b: string) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) {
    difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return difference === 0;
}

export async function decideLaunchGate(input: {
  key: string | undefined;
  cookie?: string | undefined;
  param?: string | null | undefined;
}): Promise<LaunchGateDecision> {
  if (!input.key) return { kind: "open" };
  const token = await launchAccessToken(input.key);
  if (input.param && sameDigest(await launchAccessToken(input.param), token)) {
    return { kind: "grant", token };
  }
  if (input.cookie && sameDigest(input.cookie, token)) return { kind: "open" };
  return { kind: "closed" };
}

function asLocale(value: string | undefined): Locale | undefined {
  return LOCALES.find((locale) => locale === value);
}

/** The address locale, then the stored language choice, then the default. */
export function comingSoonLocale(pathname: string, storedLocale: string | undefined): Locale {
  return asLocale(pathname.split("/")[1]) ?? asLocale(storedLocale) ?? DEFAULT_LOCALE;
}
