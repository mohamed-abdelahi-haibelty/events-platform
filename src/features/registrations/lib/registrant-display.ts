import type { KeysetCursor } from "@/lib/keyset-cursor";

import type { RegistrantFilters } from "./registrants";

export type ContactLinks = { tel: string | null; whatsapp: string | null; mailto: string | null };

/** 6 to 15 digits, an optional leading `+`: the E.164 range and local numbers. */
const PHONE = /^\+?\d{6,15}$/;
/** One address, nothing a `mailto:` link would read as extra headers or recipients. */
const EMAIL = /^[^\s@?&,;:<>"]+@[^\s@?&,;:<>"]+\.[^\s@?&,;:<>"]+$/;

/**
 * Links to reach a registrant from the consented snapshot: a call, WhatsApp (which needs
 * the international form) and an email. Anything that is not plausibly a number or an
 * address gets no link.
 */
export function contactLinks({ phone, email }: { phone?: string; email?: string }): ContactLinks {
  const number = phone?.replace(/[\s().-]/g, "") ?? "";
  const callable = PHONE.test(number);
  return {
    tel: callable ? `tel:${number}` : null,
    whatsapp: callable && number.startsWith("+") ? `https://wa.me/${number.slice(1)}` : null,
    mailto: email && EMAIL.test(email) ? `mailto:${email}` : null,
  };
}

/** A stable tone for a registrant's avatar: the same person keeps it across pages and sorts. */
export function avatarToneIndex(id: string, count: number): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % count;
}

export type FilterChip = {
  kind: "source" | "from" | "to" | "answer" | "search";
  /** The query keys removing the chip drops. */
  remove: string[];
};

/**
 * The active filters other than the status (which has its own chips), in the order of
 * the filter sheet, so each one can be read and removed without opening the sheet.
 */
export function activeFilterChips(filters: RegistrantFilters): FilterChip[] {
  return [
    ...(filters.source ? [{ kind: "source" as const, remove: ["source"] }] : []),
    ...(filters.from ? [{ kind: "from" as const, remove: ["from"] }] : []),
    ...(filters.to ? [{ kind: "to" as const, remove: ["to"] }] : []),
    ...(filters.question && filters.option
      ? [{ kind: "answer" as const, remove: ["question", "option"] }]
      : []),
    ...(filters.q ? [{ kind: "search" as const, remove: ["q"] }] : []),
  ];
}

export type PageNavigation = {
  /** "Back to the start", from the third page on. */
  start: boolean;
  /** The second page goes back to the start itself, without a cursor. */
  previous: { page: 1 } | { page: number; before: KeysetCursor } | null;
  next: { page: number; cursor: KeysetCursor } | null;
};

/**
 * The list's page links. `previous` and `next` are the keyset positions around the page
 * shown (null when nothing lies that way); a page with nothing before it is the first,
 * whatever number its address carries.
 */
export function pageNavigation({
  page: requested,
  previous,
  next,
}: {
  page: number;
  previous: KeysetCursor | null;
  next: KeysetCursor | null;
}): PageNavigation {
  const page = previous ? Math.max(requested, 2) : 1;
  return {
    start: page > 2,
    previous: !previous ? null : page === 2 ? { page: 1 } : { page: page - 1, before: previous },
    next: next ? { page: page + 1, cursor: next } : null,
  };
}
