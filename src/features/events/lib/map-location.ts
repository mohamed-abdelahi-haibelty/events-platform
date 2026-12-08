export type MapPoint = { latitude: number; longitude: number };

const NUMBER = String.raw`-?\d{1,3}(?:\.\d+)?`;
const PAIR = new RegExp(String.raw`^(${NUMBER})\s*[,\s]\s*(${NUMBER})$`);
/** Where map links carry the place's coordinates, most precise first. */
const LINK_PATTERNS = [
  // Google Maps place links: the pin itself (!3d latitude !4d longitude).
  new RegExp(String.raw`!3d(${NUMBER})!4d(${NUMBER})`),
  // Google Maps view links (@lat,lng,zoom).
  new RegExp(String.raw`@(${NUMBER}),(${NUMBER})`),
  // OpenStreetMap view links (#map=zoom/lat/lng).
  new RegExp(String.raw`#map=\d+(?:\.\d+)?/(${NUMBER})/(${NUMBER})`),
];
const PAIR_PARAMS = ["q", "query", "ll", "destination", "center"];

function point(latitude: number, longitude: number): MapPoint | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}

function pairOf(text: string) {
  const match = PAIR.exec(text.trim());
  return match ? point(Number(match[1]), Number(match[2])) : null;
}

function fromLink(text: string): MapPoint | null {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const decoded = decodeURIComponent(url.href);
  for (const pattern of LINK_PATTERNS) {
    const match = pattern.exec(decoded);
    if (match) return point(Number(match[1]), Number(match[2]));
  }
  for (const name of PAIR_PARAMS) {
    const value = url.searchParams.get(name);
    const found = value ? pairOf(value) : null;
    if (found) return found;
  }
  const lat = url.searchParams.get("mlat");
  const lng = url.searchParams.get("mlon");
  return lat && lng ? point(Number(lat), Number(lng)) : null;
}

/**
 * The place's position from what an organizer pastes: coordinates ("18.07, -15.95") or
 * a map link that contains them (Google Maps, OpenStreetMap, Apple Plans). Shortened
 * links (maps.app.goo.gl) hide the coordinates and are refused. Empty means no position.
 */
export function parseMapLocation(
  text: string,
): { ok: true; point: MapPoint | null } | { ok: false } {
  const value = text.trim();
  if (!value) return { ok: true, point: null };
  const found = /^https?:\/\//i.test(value) ? fromLink(value) : pairOf(value);
  return found ? { ok: true, point: found } : { ok: false };
}

/** A saved position as the field shows it (and reads back). */
export function formatMapLocation(latitude: number | null, longitude: number | null) {
  return latitude === null || longitude === null ? "" : `${latitude}, ${longitude}`;
}
