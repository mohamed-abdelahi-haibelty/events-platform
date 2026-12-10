import { DEFAULT_CURRENCY } from "@/lib/config";
import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";

const CONTEXT = "https://schema.org";
type NamedUrl = { name: string; url: string };
type EventInput = NamedUrl & {
  description: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  status: "published" | "cancelled";
  images: string[];
  location:
    | { name?: string | null; address?: string | null; city?: string; country: string }
    | { onlineUrl: string };
  organizer?: NamedUrl;
  free: boolean;
  availability: "InStock" | "SoldOut" | "PreOrder";
  registrationOpensAt: Date | null;
};

/** Explicit numeric UTC offset, including +00:00, in the event's own time zone. */
export function eventIso(date: Date, timeZone: string) {
  return format(new TZDate(date, timeZone), "yyyy-MM-dd'T'HH:mm:ssxxx");
}
export function buildEvent(event: EventInput) {
  const online = "onlineUrl" in event.location;
  const location =
    "onlineUrl" in event.location
      ? { "@type": "VirtualLocation", url: event.location.onlineUrl }
      : {
          "@type": "Place",
          ...(event.location.name ? { name: event.location.name } : {}),
          address: {
            "@type": "PostalAddress",
            ...(event.location.address ? { streetAddress: event.location.address } : {}),
            ...(event.location.city ? { addressLocality: event.location.city } : {}),
            addressCountry: event.location.country,
          },
        };
  return {
    "@context": CONTEXT,
    "@type": "Event",
    name: event.name,
    description: event.description,
    url: event.url,
    startDate: eventIso(event.startsAt, event.timezone),
    endDate: eventIso(event.endsAt, event.timezone),
    eventStatus: `${CONTEXT}/${event.status === "cancelled" ? "EventCancelled" : "EventScheduled"}`,
    eventAttendanceMode: `${CONTEXT}/${online ? "Online" : "Offline"}EventAttendanceMode`,
    location,
    image: event.images,
    isAccessibleForFree: event.free,
    ...(event.organizer ? { organizer: { "@type": "Organization", ...event.organizer } } : {}),
    ...(event.free
      ? {
          offers: {
            "@type": "Offer",
            url: event.url,
            price: 0,
            priceCurrency: DEFAULT_CURRENCY,
            availability: `${CONTEXT}/${event.availability}`,
            ...(event.registrationOpensAt
              ? { validFrom: eventIso(event.registrationOpensAt, event.timezone) }
              : {}),
          },
        }
      : {}),
  };
}
/** An organization; an empty description or `sameAs` list is left out. */
export function buildOrganization({
  description,
  sameAs,
  ...value
}: NamedUrl & { description?: string | null; sameAs?: readonly string[] }) {
  return {
    "@context": CONTEXT,
    "@type": "Organization",
    ...value,
    ...(description ? { description } : {}),
    ...(sameAs?.length ? { sameAs } : {}),
  };
}
export function buildWebSite(value: NamedUrl) {
  return { "@context": CONTEXT, "@type": "WebSite", ...value };
}
export function buildBreadcrumbs(items: readonly NamedUrl[]) {
  return {
    "@context": CONTEXT,
    "@type": "BreadcrumbList",
    itemListElement: items.map(({ name, url }, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name,
      item: url,
    })),
  };
}
export function buildItemList(items: readonly NamedUrl[]) {
  return {
    "@context": CONTEXT,
    "@type": "ItemList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      ...item,
    })),
  };
}
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}
