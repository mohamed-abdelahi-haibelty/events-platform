import { getAppFormatter } from "@/lib/i18n/format";

import { foldSearchText } from "./search-text";

const same = (a: string, b: string) => foldSearchText(a).includes(foldSearchText(b));

/**
 * Venue, address and city without repeating one inside another: organizers often type the
 * venue or the city again in the address. Each line adds something, in reading order.
 */
export function placeLines({
  venueName,
  venueAddress,
  city,
}: {
  venueName: string | null;
  venueAddress: string | null;
  city: string | undefined;
}): { venue: string | null; address: string | null; city: string | null } {
  const venue = venueName?.trim() || null;
  const address =
    (venueAddress ?? "")
      .split(/[,،]/)
      .map((part) => part.trim())
      .filter((part) => part && !(venue && same(venue, part)) && !(city && same(city, part)))
      .join(", ") || null;
  const cityShown = city && !(venue && same(venue, city)) && !(address && same(address, city));
  return { venue, address, city: cityShown ? city : null };
}

type Day = { startsAt: Date; endsAt: Date };

/** The hours every day shares ("09:00", "18:00"), or null when they differ. */
export function commonHours(
  days: readonly Day[],
  timeZone: string,
): { start: string; end: string } | null {
  const format = getAppFormatter({ locale: "fr", timeZone });
  const hours = days.map((day) => ({
    start: format.dateTime(day.startsAt, "eventTime"),
    end: format.dateTime(day.endsAt, "eventTime"),
  }));
  const [first] = hours;
  return first && hours.every((day) => day.start === first.start && day.end === first.end)
    ? first
    : null;
}

/**
 * A programme split by day. Items carry a time but no date; organizers list them in
 * order, so a time earlier than the one before starts the next day. Used only when that
 * gives exactly the event's days; otherwise null, and the programme stays one list.
 */
export function programmeByDay<T extends { time: string }>(
  items: readonly T[],
  dayCount: number,
): T[][] | null {
  const groups: T[][] = [];
  let previous: string | null = null;
  for (const item of items) {
    const group = groups.at(-1);
    if (!group || (previous !== null && item.time < previous)) groups.push([item]);
    else group.push(item);
    previous = item.time;
  }
  return dayCount > 1 && groups.length === dayCount ? groups : null;
}
