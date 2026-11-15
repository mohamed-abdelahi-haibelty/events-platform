const MAX_STEM_LENGTH = 60;

/**
 * Public address segment of an organizer, from its name: ASCII words joined by hyphens
 * (the database allows only `[a-z0-9-]`). Names without Latin letters or digits use a
 * neutral stem; the caller adds a random suffix when the slug is already taken.
 */
export function generateOrganizerSlug(name: string, suffix?: string): string {
  if (suffix !== undefined && !/^[a-z0-9]{6,12}$/.test(suffix))
    throw new RangeError("Invalid slug suffix");
  const words = name
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  let stem = "";
  for (const word of words) {
    const next = stem ? `${stem}-${word}` : word;
    if (next.length > MAX_STEM_LENGTH) break;
    stem = next;
  }
  stem ||= words[0]?.slice(0, MAX_STEM_LENGTH) ?? "organisateur";
  return suffix ? `${stem}-${suffix}` : stem;
}
