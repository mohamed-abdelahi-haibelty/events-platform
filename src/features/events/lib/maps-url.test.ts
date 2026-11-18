import { expect, it } from "vitest";

import { mapsUrl } from "./maps-url";

const place = {
  venueName: "Palais des congrès",
  venueAddress: null,
  latitude: null,
  longitude: null,
};

it("searches the coordinates when known, else the venue and city", () => {
  expect(mapsUrl({ ...place, latitude: 18.08, longitude: -15.97 }, "Nouakchott")).toBe(
    "https://www.google.com/maps/search/?api=1&query=18.08%2C-15.97",
  );
  expect(mapsUrl(place, "Nouakchott")).toBe(
    "https://www.google.com/maps/search/?api=1&query=Palais+des+congr%C3%A8s%2C+Nouakchott",
  );
  expect(mapsUrl({ ...place, venueName: null }, null)).toBeNull();
});
