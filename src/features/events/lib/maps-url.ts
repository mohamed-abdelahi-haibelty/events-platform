type Place = {
  venueName: string | null;
  venueAddress: string | null;
  latitude: number | null;
  longitude: number | null;
};

/**
 * An address search on the reader's maps app (no map is embedded): the coordinates when
 * known, else the venue, address and city. Null when there is nothing to search for.
 */
export function mapsUrl(place: Place, city: string | null | undefined): string | null {
  const url = new URL("https://www.google.com/maps/search/");
  url.searchParams.set("api", "1");
  const text = [place.venueName, place.venueAddress, city].filter(Boolean).join(", ");
  url.searchParams.set(
    "query",
    place.latitude !== null && place.longitude !== null
      ? `${place.latitude},${place.longitude}`
      : text,
  );
  return text || place.latitude !== null ? url.toString() : null;
}
