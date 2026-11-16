import { expect, test } from "vitest";
import { publishedChanges, type PublishedSnapshot } from "./published-edit";

const day = {
  dayDate: "2026-11-28",
  startsAt: new Date("2026-11-28T16:00Z"),
  endsAt: new Date("2026-11-28T23:00Z"),
};
const before: PublishedSnapshot = {
  startsAt: new Date("2026-11-28T16:00Z"),
  endsAt: new Date("2026-11-28T23:00Z"),
  timezone: "Africa/Nouakchott",
  days: [day],
  cityId: "city",
  venueName: "Salle A",
  venueAddress: "Rue 1",
  latitude: null,
  longitude: null,
  isOnline: false,
  capacity: 100,
  registeredCount: 40,
};

test("descriptive or unchanged fields need nothing", () => {
  expect(publishedChanges(before, { ...before })).toEqual({
    capacityBelowCount: false,
    sensitive: [],
  });
  expect(publishedChanges(before, { ...before, capacity: 40 }).capacityBelowCount).toBe(false);
});

test("a date change needs confirmation", () => {
  expect(
    publishedChanges(before, { ...before, endsAt: new Date("2026-11-28T23:30Z") }).sensitive,
  ).toEqual(["dates"]);
  expect(
    publishedChanges(before, {
      ...before,
      days: [{ ...day, endsAt: new Date("2026-11-28T22:00Z") }],
    }).sensitive,
  ).toEqual(["dates"]);
});

test("a venue change needs confirmation", () => {
  for (const change of [
    { cityId: "other" },
    { venueName: "Salle B" },
    { venueAddress: null },
    { latitude: 18.08 },
    { isOnline: true },
  ])
    expect(publishedChanges(before, { ...before, ...change }).sensitive).toEqual(["venue"]);
});

test("capacity below the registered count is blocked", () => {
  expect(publishedChanges(before, { ...before, capacity: 39 }).capacityBelowCount).toBe(true);
  expect(publishedChanges(before, { ...before, capacity: null }).capacityBelowCount).toBe(false);
});
