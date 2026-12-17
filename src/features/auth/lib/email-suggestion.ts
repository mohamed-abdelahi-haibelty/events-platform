/** The mail providers most participants use; a near miss of one is almost always a slip. */
const PROVIDERS = [
  "gmail.com",
  "yahoo.com",
  "yahoo.fr",
  "hotmail.com",
  "hotmail.fr",
  "outlook.com",
  "outlook.fr",
  "live.com",
  "live.fr",
  "icloud.com",
] as const;

const MAX_DISTANCE = 2;

/** Edit distance (insert, delete, replace) between two short strings. */
function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

/**
 * The address with a common provider's domain when the typed domain is one or two
 * letters away from it (`awa@gmial.com` → `awa@gmail.com`), otherwise null.
 */
export function suggestEmail(value: string): string | null {
  const email = value.trim();
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1).toLowerCase();
  if (domain.length < 5 || !domain.includes(".")) return null;
  if ((PROVIDERS as readonly string[]).includes(domain)) return null;
  let best: { provider: string; distance: number } | null = null;
  for (const provider of PROVIDERS) {
    const gap = distance(domain, provider);
    if (gap <= MAX_DISTANCE && (!best || gap < best.distance)) best = { provider, distance: gap };
  }
  return best ? `${local}@${best.provider}` : null;
}
