/**
 * The digits to look for in stored phone numbers when an administrator types a number
 * the way people write it ("36 00 00 01", "00222 36…", "+222-36…"). Stored numbers are
 * E.164, so the international prefix 00 is dropped. Text, or fewer than four digits,
 * is not a phone search.
 */
export function phoneSearchDigits(query: string): string | null {
  const trimmed = query.trim();
  if (!/^[\d\s+().-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  const local = trimmed.startsWith("00") ? digits.slice(2) : digits;
  return local.length >= 4 ? local : null;
}
