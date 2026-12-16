import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";

import { DEFAULT_TIME_ZONE, OPTIONS } from "@/lib/config";

type Currency = (typeof OPTIONS.currencies)[number];

/** What people write for each currency next to an amount. */
const CURRENCY_WORDS: readonly (readonly [RegExp, Currency])[] = [
  [/mru|um|أوقية/i, "MRU"],
  [/eur|€/i, "EUR"],
  [/usd|\$/i, "USD"],
];

/** The currency written with an amount ("15 000 MRU", "200 €"), or `null`. */
export function typedCurrency(input: string): Currency | null {
  return CURRENCY_WORDS.find(([word]) => word.test(input))?.[1] ?? null;
}

/**
 * An amount typed by an administrator in minor units (two decimals, ISO 4217 for MRU), or
 * `null` when it is not a positive amount. Spaces, dots or commas may separate thousands
 * ("15 000", "15.000", "15,000.50") and the currency may follow ("15 000 MRU").
 */
export function parseAmount(input: string): number | null {
  const typed = CURRENCY_WORDS.reduce((text, [word]) => text.replace(word, ""), input).replace(
    /\s/g,
    "",
  );
  const match =
    /^(\d{1,3}(?:([.,])\d{3})(?:\2\d{3})*)(?:(?!\2)[.,](\d{1,2}))?$/.exec(typed) ??
    /^(\d{1,12})()(?:[.,](\d{1,2}))?$/.exec(typed);
  if (!match) return null;
  const major = Number((match[1] ?? "").replace(/[.,]/g, ""));
  const minor = major * 100 + Number((match[3] ?? "").padEnd(2, "0"));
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
