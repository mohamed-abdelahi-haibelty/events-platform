import { describe, expect, test } from "vitest";

import { formatMapLocation, parseMapLocation } from "./map-location";

describe("parseMapLocation", () => {
  test("an empty field means no position", () => {
    expect(parseMapLocation("")).toEqual({ ok: true, point: null });
    expect(parseMapLocation("   ")).toEqual({ ok: true, point: null });
  });

  test.each([
    ["18.0735, -15.9582", 18.0735, -15.9582],
    ["18.0735,-15.9582", 18.0735, -15.9582],
    ["18.0735 -15.9582", 18.0735, -15.9582],
    ["https://www.google.com/maps/@18.0735,-15.9582,15z", 18.0735, -15.9582],
    ["https://www.google.com/maps?q=18.0735,-15.9582", 18.0735, -15.9582],
    ["https://www.google.com/maps/search/?api=1&query=18.0735%2C-15.9582", 18.0735, -15.9582],
    [
      "https://www.google.com/maps/place/Palais+des+Congr%C3%A8s/@18.09,-15.97,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d18.0912!4d-15.9734",
      18.0912,
      -15.9734,
    ],
    ["https://www.openstreetmap.org/#map=17/18.0861/-15.9785", 18.0861, -15.9785],
    ["https://www.openstreetmap.org/?mlat=18.0861&mlon=-15.9785", 18.0861, -15.9785],
    ["https://maps.apple.com/?ll=18.0861,-15.9785", 18.0861, -15.9785],
  ])("reads %s", (text, latitude, longitude) => {
    expect(parseMapLocation(text)).toEqual({ ok: true, point: { latitude, longitude } });
  });

  test.each([
    "Palais des congrès",
    "https://maps.app.goo.gl/AbCdEf123",
    "95, 10",
    "18.07, 200",
    "https://www.google.com/maps/place/Nouakchott",
  ])("refuses %s", (text) => {
    expect(parseMapLocation(text)).toEqual({ ok: false });
  });
});

test("a saved position is shown as coordinates the field reads back", () => {
  expect(formatMapLocation(18.0735, -15.9582)).toBe("18.0735, -15.9582");
  expect(formatMapLocation(null, null)).toBe("");
  expect(parseMapLocation(formatMapLocation(18.0735, -15.9582))).toEqual({
    ok: true,
    point: { latitude: 18.0735, longitude: -15.9582 },
  });
});
