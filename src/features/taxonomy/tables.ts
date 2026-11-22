import { events } from "@/db/schema/events";
import { cities, domains, eventTypes } from "@/db/schema/taxonomy";
import type { TaxonomyKind } from "./lib/merge";

export const taxonomyTables = {
  domain: { table: domains, eventColumn: events.domainId },
  event_type: { table: eventTypes, eventColumn: events.eventTypeId },
  city: { table: cities, eventColumn: events.cityId },
} as const satisfies Record<TaxonomyKind, object>;
