export type PublishedSnapshot = {
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  days: { dayDate: string; startsAt: Date; endsAt: Date }[];
  cityId: string | null;
  venueName: string | null;
  venueAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  isOnline: boolean;
  capacity: number | null;
  registeredCount: number;
};
export type SensitiveChange = "dates" | "venue";

const daysKey = (days: PublishedSnapshot["days"]) =>
  days.map((day) => `${day.dayDate}|${+day.startsAt}|${+day.endsAt}`).join(",");

/**
 * What an edit of a published event changes beyond its description. A capacity below
 * the registered count is refused; a new date or venue needs the organizer's
 * confirmation, is logged and asks moderators for a light re-check.
 */
export function publishedChanges(before: PublishedSnapshot, after: PublishedSnapshot) {
  const sensitive: SensitiveChange[] = [];
  if (
    +before.startsAt !== +after.startsAt ||
    +before.endsAt !== +after.endsAt ||
    before.timezone !== after.timezone ||
    daysKey(before.days) !== daysKey(after.days)
  )
    sensitive.push("dates");
  if (
    before.cityId !== after.cityId ||
    before.venueName !== after.venueName ||
    before.venueAddress !== after.venueAddress ||
    before.latitude !== after.latitude ||
    before.longitude !== after.longitude ||
    before.isOnline !== after.isOnline
  )
    sensitive.push("venue");
  return {
    capacityBelowCount: after.capacity !== null && after.capacity < after.registeredCount,
    sensitive,
  };
}
