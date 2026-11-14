/** Caller supplies the primary-locale title and a random short alphanumeric suffix. */
export function generateEventSlug(title: string, suffix: string): string {
  if (!/^[a-z0-9]{6,12}$/.test(suffix)) throw new RangeError("Invalid slug suffix");
  const stem = title
    .normalize("NFD")
    .replace(/([a-zA-Z])\p{M}+/gu, "$1")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
  return `${stem || "event"}-${suffix}`;
}
export function resolveEventSlug(
  event: { slug: string; publishedAt: Date | null },
  title: string,
  suffix: string,
): string {
  return event.publishedAt ? event.slug : generateEventSlug(title, suffix);
}
