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

export type AuditFilters = {
  family?: AuditFamily;
  /** An actor is searched by account e-mail, or by id (a link from an entry). */
  actor?: { email: string } | { id: string };
  entityType?: AuditEntityType;
  entity?: string;
  from?: string;
  to?: string;
};

const one = z.preprocess((value) => (Array.isArray(value) ? undefined : value), z.unknown());
const optional = <T extends z.ZodType>(schema: T) => one.pipe(schema.optional()).catch(undefined);

const uuid = z.uuid().transform((id) => id.toLowerCase());

const paramsSchema = z.object({
  family: optional(z.enum(AUDIT_FAMILY_KEYS)),
  actor: optional(
    z
      .string()
      .trim()
      .max(AUDIT.filterMaxLength)
      .pipe(z.union([uuid, z.email().transform((email) => email.toLowerCase())])),
  ),
  entityType: optional(z.enum(AUDIT_ENTITY_TYPES)),
  entity: optional(uuid),
  from: optional(z.iso.date()),
  to: optional(z.iso.date()),
});

/** The viewer's filters from the address; anything malformed is ignored, not an error. */
export function parseAuditFilters(
  input: Record<string, string | string[] | undefined>,
): AuditFilters {
  const parsed = paramsSchema.parse(input);
  const filters: AuditFilters = {};
  if (parsed.family) filters.family = parsed.family;
  if (parsed.actor)
    filters.actor = z.uuid().safeParse(parsed.actor).success
      ? { id: parsed.actor }
      : { email: parsed.actor };
  if (parsed.entityType) filters.entityType = parsed.entityType;
  if (parsed.entity) filters.entity = parsed.entity;
  const [from, to] =
    parsed.from && parsed.to && parsed.from > parsed.to
      ? [parsed.to, parsed.from]
      : [parsed.from, parsed.to];
  if (from) filters.from = from;
  if (to) filters.to = to;
  return filters;
}

/** The filters as query-string entries (pagination links, the export link). */
export function auditFilterQuery(filters: AuditFilters): Record<string, string> {
  const query: Record<string, string> = {};
  if (filters.family) query.family = filters.family;
  if (filters.actor)
    query.actor = "email" in filters.actor ? filters.actor.email : filters.actor.id;
  if (filters.entityType) query.entityType = filters.entityType;
  if (filters.entity) query.entity = filters.entity;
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
