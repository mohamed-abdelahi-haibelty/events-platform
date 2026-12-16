import { z } from "zod";

/**
 * A keyset position in a list ordered by a timestamp then an id. The timestamp keeps
 * Postgres's microseconds (`YYYY-MM-DDTHH:MM:SS.ffffffZ`), or rows sharing a
 * millisecond would repeat or vanish between pages.
 */
export type KeysetCursor = { at: string; id: string };

const cursorSchema = z.object({ at: z.iso.datetime({ precision: 6 }), id: z.uuid() });

function encodeBase64Url(text: string) {
  const bytes = new TextEncoder().encode(text);
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function decodeBase64Url(value: string) {
  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

/** The URL form of a cursor (`?cursor=…`). */
export function encodeKeysetCursor(cursor: KeysetCursor): string {
  return encodeBase64Url(`${cursor.at}|${cursor.id}`);
}

/** Reads a URL cursor; anything malformed is `null` (start from the first page). */
export function parseKeysetCursor(value: string | null | undefined): KeysetCursor | null {
  if (!value || value.length > 200 || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const [at, id, ...rest] = decodeBase64Url(value).split("|");
    if (rest.length > 0) return null;
    const parsed = cursorSchema.safeParse({ at, id });
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** A page of a list: after `cursor`, or before it when the reader goes back. */
export type KeysetPosition = { cursor: KeysetCursor | null; back: boolean };

/**
 * Cuts a page from rows read with one extra (`size + 1`). Going back, the rows were read
 * in the reverse order from the cursor, so they are turned round; the page that was left
 * is then always next.
 */
export function keysetPage<Row>(
  read: readonly Row[],
  size: number,
  { cursor, back }: { cursor: unknown; back: boolean },
): { rows: Row[]; hasPrevious: boolean; hasNext: boolean } {
  const more = read.length > size;
  const rows = read.slice(0, size);
  const backward = back && Boolean(cursor);
  if (backward) rows.reverse();
  return {
    rows,
    hasPrevious: backward ? more : Boolean(cursor),
    hasNext: backward || more,
  };
}
