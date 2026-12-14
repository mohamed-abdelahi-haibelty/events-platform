/**
 * Rules of the check-in screen's door loop: what the walk-in form receives from a search
 * that found nobody, which results share a full name, and what Enter validates.
 */

/** Digits with the separators people type in a phone number. */
const PHONE = /^\+?[\d\s.-]+$/;

/** A search that found nobody, split into the walk-in form's fields. */
export function walkInPrefill(q: string) {
  const term = q.trim().replace(/\s+/g, " ");
  if (PHONE.test(term)) return { firstName: "", lastName: "", phone: term };
  const [firstName = "", ...rest] = term.split(" ");
  return { firstName, lastName: rest.join(" "), phone: "" };
}

const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr").replace(/\s+/g, " ").trim();

/** Results whose full name another result shares (case and accents aside). */
export function sameNameIds(rows: { id: string; firstName: string; lastName: string }[]) {
  const byName = new Map<string, string[]>();
  for (const row of rows) {
    const key = fold(`${row.firstName} ${row.lastName}`);
    byName.set(key, [...(byName.get(key) ?? []), row.id]);
  }
  return new Set([...byName.values()].filter((ids) => ids.length > 1).flat());
}

/** The one result Enter validates: a single result, confirmed, not yet present. */
export function enterTarget(
  rows: { id: string; status: "confirmed" | "cancelled"; checkIn: unknown }[],
  canValidate: boolean,
) {
  const [only, ...others] = rows;
  if (!canValidate || !only || others.length) return null;
  return only.status === "confirmed" && !only.checkIn ? only.id : null;
}
