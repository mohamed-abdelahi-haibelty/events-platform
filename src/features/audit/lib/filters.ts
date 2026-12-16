import { TZDate } from "@date-fns/tz";
import { addDays } from "date-fns";
import { z } from "zod";

import { AUDIT, DEFAULT_TIME_ZONE } from "@/lib/config";

import { AUDIT_FAMILY_KEYS, type AuditFamily } from "./families";

/** Entity types written to the log, offered in the viewer's entity filter. */
export const AUDIT_ENTITY_TYPES = [
  "event",
  "organizer",
  "user",
  "registration",
  "check_in",
  "event_staff",
  "event_claim",
  "option_request",
  "card_template",
  "card_artwork_submission",
  "data_request",
  "support_request",
  "organizer_document",
  "domain",
  "event_type",
  "city",
] as const;
export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];

/** The family filter: a sensitive family, or "other" for the recorded non-sensitive actions. */
export const AUDIT_FILTER_FAMILIES = [...AUDIT_FAMILY_KEYS, "other"] as const;
export type AuditFilterFamily = AuditFamily | "other";

export type AuditFilters = {
  family?: AuditFilterFamily;
  /** An actor by account e-mail, by id (a link from an entry), or by part of their name. */
  actor?: { email: string } | { id: string } | { name: string };
  entityType?: AuditEntityType;
  /** An item by id (a link from an entry or an admin page). */
  entity?: string;
  /** An item by part of its name (organizer, event title, account). */
  entityName?: string;
  from?: string;
  to?: string;
};

const one = z.preprocess((value) => (Array.isArray(value) ? undefined : value), z.unknown());
const optional = <T extends z.ZodType>(schema: T) => one.pipe(schema.optional()).catch(undefined);

const uuid = z.uuid().transform((id) => id.toLowerCase());
const text = z.string().trim().min(2).max(AUDIT.filterMaxLength);

const paramsSchema = z.object({
  family: optional(z.enum(AUDIT_FILTER_FAMILIES)),
  actor: optional(text),
  entityType: optional(z.enum(AUDIT_ENTITY_TYPES)),
  entity: optional(text),
  from: optional(z.iso.date()),
  to: optional(z.iso.date()),
});

type Params = Record<string, string | string[] | undefined>;
const FILTER_KEYS = ["family", "actor", "entityType", "entity", "from", "to"] as const;

/**
 * The viewer's filters from the address. A typed name is searched by name; a value that
 * cannot be used is left out, and `ignoredAuditParams` names it so the page can say so.
 */
export function parseAuditFilters(input: Params): AuditFilters {
  const parsed = paramsSchema.parse(input);
  const filters: AuditFilters = {};
  if (parsed.family) filters.family = parsed.family;
  if (parsed.actor) {
    const id = uuid.safeParse(parsed.actor);
    const email = z.email().safeParse(parsed.actor);
    filters.actor = id.success
      ? { id: id.data }
      : email.success
        ? { email: email.data.toLowerCase() }
        : { name: parsed.actor };
  }
  if (parsed.entityType) filters.entityType = parsed.entityType;
  if (parsed.entity) {
    const id = uuid.safeParse(parsed.entity);
    if (id.success) filters.entity = id.data;
    else filters.entityName = parsed.entity;
  }
  const [from, to] =
    parsed.from && parsed.to && parsed.from > parsed.to
      ? [parsed.to, parsed.from]
      : [parsed.from, parsed.to];
  if (from) filters.from = from;
  if (to) filters.to = to;
  return filters;
}

/** The filters that were given in the address but could not be applied. */
export function ignoredAuditParams(input: Params): (typeof FILTER_KEYS)[number][] {
  const parsed = paramsSchema.parse(input);
  return FILTER_KEYS.filter((key) => {
    const raw = input[key];
    const given = Array.isArray(raw) || (typeof raw === "string" && raw.trim() !== "");
    return given && parsed[key] === undefined;
  });
}

/** The filters as query-string entries (pagination links, the export link). */
export function auditFilterQuery(filters: AuditFilters): Record<string, string> {
  const query: Record<string, string> = {};
  if (filters.family) query.family = filters.family;
  if (filters.actor)
    query.actor =
      "email" in filters.actor
        ? filters.actor.email
        : "id" in filters.actor
          ? filters.actor.id
          : filters.actor.name;
  if (filters.entityType) query.entityType = filters.entityType;
  if (filters.entity) query.entity = filters.entity;
  if (filters.entityName) query.entity = filters.entityName;
  if (filters.from) query.from = filters.from;
  if (filters.to) query.to = filters.to;
  return query;
}

/** Whole days in the platform's time zone: from the start of `from` to the end of `to`. */
export function auditDayRange(filters: Pick<AuditFilters, "from" | "to">): {
  from: Date | null;
  before: Date | null;
} {
  const start = (date: string) => {
    const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
    return TZDate.tz(DEFAULT_TIME_ZONE, year, month - 1, day);
  };
  return {
    from: filters.from ? new Date(start(filters.from).getTime()) : null,
    before: filters.to ? new Date(addDays(start(filters.to), 1).getTime()) : null,
  };
}

/** Where each item type sits in the filter's list, so sixteen names can be scanned. */
export const AUDIT_ENTITY_GROUPS = {
  people: ["user", "organizer", "organizer_document", "data_request"],
  events: [
    "event",
    "event_claim",
    "registration",
    "check_in",
    "event_staff",
    "option_request",
    "support_request",
  ],
  cards: ["card_template", "card_artwork_submission"],
  taxonomy: ["domain", "event_type", "city"],
} as const satisfies Record<string, readonly AuditEntityType[]>;

/** The ready-made periods, today included, as days in the platform's time zone. */
export function auditPresets(now: Date) {
  const today = TZDate.tz(DEFAULT_TIME_ZONE, now.getTime());
  const day = (date: Date) => {
    const local = TZDate.tz(DEFAULT_TIME_ZONE, date.getTime());
    const two = (value: number) => String(value).padStart(2, "0");
    return `${local.getFullYear()}-${two(local.getMonth() + 1)}-${two(local.getDate())}`;
  };
  const to = day(today);
  return {
    today: { from: to, to },
    week: { from: day(addDays(today, -6)), to },
    month: { from: day(addDays(today, -29)), to },
  };
}
