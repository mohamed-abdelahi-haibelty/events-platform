import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";

import { DEFAULT_TIME_ZONE, OPTIONS } from "@/lib/config";

/**
 * An amount typed by an administrator ("15 000", "15000,50") in minor units (two
 * decimals, ISO 4217 for MRU), or `null` when it is not a positive amount.
 */
export function parseAmount(input: string): number | null {
  const normalized = input.replace(/[\s  ]/g, "").replace(",", ".");
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) return null;
  const minor = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  if (minor <= 0 || minor > OPTIONS.maxQuoteMinorUnits) return null;
  return minor;
}

export function toMajorUnits(minor: number): number {
  return minor / 100;
}

/**
 * A quote can be accepted through its last valid day, in the agency's time zone. A
 * quote sent without a validity date stays open until it is replaced or cancelled.
 */
export function isQuoteValid(validUntil: string | null, now: Date): boolean {
  if (validUntil === null) return true;
  return format(new TZDate(now, DEFAULT_TIME_ZONE), "yyyy-MM-dd") <= validUntil;
}
