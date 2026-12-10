import { describe, expect, it } from "vitest";
import {
  buildEvent,
  buildBreadcrumbs,
  buildItemList,
  buildOrganization,
  buildWebSite,
  serializeJsonLd,
} from "./structured-data";

const event = {
  name: "Forum",
  description: "A forum",
  url: "https://example.com/fr/evenements/forum",
  startsAt: new Date("2026-12-01T10:00:00Z"),
  endsAt: new Date("2026-12-01T14:00:00Z"),
  timezone: "Africa/Nouakchott",
  images: ["https://example.com/cover.jpg"],
  status: "published" as const,
  location: { name: "Centre", address: "Rue 1", city: "Nouakchott", country: "MR" },
  organizer: { name: "Host", url: "https://example.com/host" },
  free: true,
  availability: "InStock" as const,
  registrationOpensAt: new Date("2026-11-01T00:00:00Z"),
};

describe("Event structured data", () => {
  it("describes free admission with required and available recommended facts", () => {
    expect(buildEvent(event)).toMatchObject({
      "@type": "Event",
      name: "Forum",
      startDate: "2026-12-01T10:00:00+00:00",
      endDate: "2026-12-01T14:00:00+00:00",
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      location: {
        "@type": "Place",
        address: { "@type": "PostalAddress", addressLocality: "Nouakchott" },
      },
      offers: {
        price: 0,
        priceCurrency: "MRU",
        validFrom: "2026-11-01T00:00:00+00:00",
        availability: "https://schema.org/InStock",
      },
      organizer: { "@type": "Organization" },
    });
  });
  it("does not invent a numeric price for paid-entry free text", () => {
    expect(buildEvent({ ...event, free: false })).not.toHaveProperty("offers");
  });
  it("keeps multi-day end and local offsets", () => {
    expect(
      buildEvent({ ...event, timezone: "Europe/Paris", endsAt: new Date("2026-12-04T14:00:00Z") }),
    ).toMatchObject({
      startDate: "2026-12-01T11:00:00+01:00",
      endDate: "2026-12-04T15:00:00+01:00",
    });
  });
  it("retains cancelled dates and marks cancellation", () => {
    expect(buildEvent({ ...event, status: "cancelled" })).toMatchObject({
      eventStatus: "https://schema.org/EventCancelled",
      startDate: "2026-12-01T10:00:00+00:00",
    });
  });
  it("supports an explicit online location without fabricating a street address", () => {
    expect(
      buildEvent({ ...event, location: { onlineUrl: "https://example.com/live" } }),
    ).toMatchObject({
      eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
      location: { "@type": "VirtualLocation", url: "https://example.com/live" },
    });
  });
});
it("escapes script terminators and unicode separators", () => {
  const serialized = serializeJsonLd({ text: "</script>\u2028\u2029" });
  expect(serialized).not.toContain("<");
  expect(JSON.parse(serialized)).toEqual({ text: "</script>\u2028\u2029" });
});
it("builds organization, website and ordered breadcrumb/list markup", () => {
  const items = [{ name: "Home", url: "https://example.com/" }];
  expect(buildOrganization({ name: "Home", url: "https://example.com/" })).toMatchObject({
    "@type": "Organization",
    name: "Home",
  });
  expect(
    buildOrganization({
      name: "Org",
      url: "https://example.com/fr/organisateurs/org",
      description: "About",
      sameAs: ["https://org.example"],
    }),
  ).toEqual({
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Org",
    url: "https://example.com/fr/organisateurs/org",
    description: "About",
    sameAs: ["https://org.example"],
  });
  expect(buildOrganization({ name: "Bare", url: "https://example.com/", sameAs: [] })).toEqual({
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Bare",
    url: "https://example.com/",
  });
  expect(buildWebSite({ name: "Home", url: "https://example.com/" })).toMatchObject({
    "@type": "WebSite",
  });
  expect(buildBreadcrumbs(items)).toMatchObject({
    itemListElement: [{ position: 1, item: items[0]?.url }],
  });
  expect(buildItemList(items)).toMatchObject({
    itemListElement: [{ position: 1, url: items[0]?.url }],
  });
});
