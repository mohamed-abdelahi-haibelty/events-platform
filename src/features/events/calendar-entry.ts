import "server-only";

import { listCities } from "@/features/taxonomy/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import type { Locale } from "@/lib/config";
import { publicEnv } from "@/lib/env";
import { getPathname } from "@/lib/i18n/navigation";

import type { CalendarExportEvent } from "./lib/calendar-export";
import type { PublicEvent } from "./queries";

/** The absolute, locale-prefixed address of an event page: what people share. */
export function eventCanonicalUrl(slug: string, locale: Locale) {
  const path = getPathname({ locale, href: { pathname: "/events/[slug]", params: { slug } } });
  return new URL(path, publicEnv.NEXT_PUBLIC_APP_URL).toString();
}

/** The event as a calendar entry in `locale`: venue, address and city as the location. */
export async function calendarEntryFor(
  event: PublicEvent,
  locale: Locale,
): Promise<CalendarExportEvent> {
  const city = (await listCities(true)).find((entry) => entry.id === event.cityId);
  const location = [event.venueName, event.venueAddress, city && localizedName(city, locale)]
    .filter(Boolean)
    .join(", ");
  return {
    id: event.id,
    title: event.translation.title,
    description: event.translation.summary,
    location: location || null,
    url: eventCanonicalUrl(event.slug, locale),
    status: event.status === "cancelled" ? "cancelled" : "published",
    days: event.days,
  };
}
