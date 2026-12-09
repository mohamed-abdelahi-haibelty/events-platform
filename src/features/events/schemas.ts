import { z } from "zod";
import { questionListIssues } from "@/features/registrations/lib/question-list";
import {
  hasOptions,
  PROFILE_FIELDS,
  QUESTION_KINDS,
  type LocalizedText,
} from "@/features/registrations/lib/questions";
import { ADMIN, EVENT_AUTHORING, LOCALES, REGISTRATION_QUESTIONS } from "@/lib/config";
import { buildEventDays } from "./lib/days";
import { parseMapLocation } from "./lib/map-location";
import { isTimeZone, zonedInstant } from "./lib/local-time";

export const eventStatusSchema = z.enum([
  "draft",
  "submitted",
  "published",
  "rejected",
  "cancelled",
  "archived",
]);
export const eventDaySchema = z.object({
  dayDate: z.iso.date(),
  startsAt: z.date(),
  endsAt: z.date(),
});
export const eventValidationSchema = z.object({
  startsAt: z.date(),
  endsAt: z.date(),
  timezone: z.string(),
  entryType: z.enum(["free", "paid"]),
  capacity: z.number().int().positive().nullable(),
  registeredCount: z.number().int().nonnegative(),
  registrationOpensAt: z.date().nullable(),
  registrationClosesAt: z.date().nullable(),
  ctaMode: z.enum(["register", "external_link", "contact", "none"]),
  ctaUrl: z.string().nullable(),
  translations: z
    .array(z.object({ locale: z.enum(["fr", "ar", "en"]), title: z.string().trim().min(1) }))
    .min(1),
  days: z.array(eventDaySchema).min(1),
});
export type EventValidation = z.infer<typeof eventValidationSchema>;

/* ── Authoring (organizer editor) ─────────────────────────────────────────────────
 * Form values arrive as strings: empty text means "none". Drafts may be incomplete,
 * but every saved step keeps the database constraints (dates in order, capacity for
 * paid entry, coordinates in range); completeness is checked when submitting. */

const A = EVENT_AUTHORING;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const localeSchema = z.enum(LOCALES);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || null);
const optionalUuid = z
  .union([z.literal(""), z.uuid()])
  .optional()
  .transform((value) => value || null);
const optionalDate = z
  .union([z.literal(""), z.iso.date()])
  .optional()
  .transform((value) => value || null);
const timeSchema = z.string().regex(TIME, { error: "chooseTime" });
const optionalTime = z
  .union([z.literal(""), timeSchema])
  .optional()
  .transform((value) => value || null);
/** A switch posts "true"/"false" through a hidden input; a checkbox posts a boolean. */
const flag = z
  .union([z.boolean(), z.enum(["true", "false"]).transform((value) => value === "true")])
  .optional()
  .transform((value) => value ?? false);
const optionalNumber = (schema: z.ZodNumber) =>
  z.preprocess(
    (value) => (value === "" || value === undefined || value === null ? null : Number(value)),
    schema.nullable(),
  );
export const httpsUrl = z
  .union([z.literal(""), z.url({ protocol: /^https$/, hostname: z.regexes.domain }).max(500)])
  .optional()
  .transform((value) => value || null);

const range = {
  startDate: z.iso.date({ error: "chooseDate" }),
  startTime: timeSchema,
  endDate: z.iso.date({ error: "chooseDate" }),
  endTime: timeSchema,
  timezone: z.string().refine(isTimeZone, { error: "invalid" }),
};
type Range = {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  timezone: string;
};

/** Start and end as instants, or why not (issue on the field to correct). */
export function eventRange(value: Range) {
  const startsAt = zonedInstant(value.startDate, value.startTime, value.timezone);
  const endsAt = zonedInstant(value.endDate, value.endTime, value.timezone);
  return startsAt && endsAt && endsAt >= startsAt ? { startsAt, endsAt } : null;
}
function checkRange(value: Range, ctx: z.RefinementCtx) {
  if (!isTimeZone(value.timezone)) return;
  const bounds = eventRange(value);
  if (!bounds) {
    ctx.addIssue({ code: "custom", path: ["endDate"], message: "dateOrder" });
    return;
  }
  if (bounds.endsAt.getTime() - bounds.startsAt.getTime() > A.maxDays * 86_400_000)
    ctx.addIssue({ code: "custom", path: ["endDate"], message: "tooManyDays" });
}

/** The first save: the minimum every event row needs (a titled translation and dates). */
export const createEventSchema = z
  .object({
    step: z.literal("create"),
    organizerId: z.uuid(),
    contentLocale: localeSchema,
    title: z.string().trim().min(1).max(A.titleMaxLength),
    ...range,
  })
  .superRefine(checkRange);

const translationText = z.object({
  title: optionalText(A.titleMaxLength),
  summary: optionalText(A.summaryMaxLength),
  description: optionalText(A.descriptionMaxLength),
});
/**
 * The event's text in its content language, its domain and type. A language left out
 * is kept as saved: the editor sends the content language here and each translation
 * with the `translation` step. A changed content language relabels the saved text.
 */
export const basicsStepSchema = z
  .object({
    step: z.literal("basics"),
    eventId: z.uuid(),
    contentLocale: localeSchema,
    translations: z.object({
      fr: translationText.optional(),
      ar: translationText.optional(),
      en: translationText.optional(),
    }),
    domainId: optionalUuid,
    eventTypeId: optionalUuid,
  })
  .superRefine((value, ctx) => {
    for (const locale of LOCALES) {
      const text = value.translations[locale];
      const isMain = locale === value.contentLocale;
      if (!text && !isMain) continue;
      // The content language always has its title; a translation needs one once started.
      if (!text?.title && (isMain || text?.summary || text?.description))
        ctx.addIssue({
          code: "custom",
          path: ["translations", locale, "title"],
          message: "required",
        });
    }
  });

const dayInput = z.object({
  date: z.iso.date(),
  label: optionalText(A.dayLabelMaxLength),
  start: optionalTime,
  end: optionalTime,
});
export const scheduleStepSchema = z
  .object({
    step: z.literal("schedule"),
    eventId: z.uuid(),
    ...range,
    days: z.array(dayInput).max(A.maxDays).optional().default([]),
    isOnline: flag,
    cityId: optionalUuid,
    venueName: optionalText(A.venueMaxLength),
    venueAddress: optionalText(A.addressMaxLength),
    /** Coordinates or a map link that contains them (`parseMapLocation`); empty for none. */
    mapLocation: z.string().trim().max(2000).optional().default(""),
    /** A published event's new date or venue, confirmed by the organizer. */
    confirmed: flag,
  })
  .superRefine((value, ctx) => {
    checkRange(value, ctx);
    if (!parseMapLocation(value.mapLocation).ok)
      ctx.addIssue({ code: "custom", path: ["mapLocation"], message: "mapLocation" });
    const bounds = isTimeZone(value.timezone) ? eventRange(value) : null;
    if (!bounds) return;
    value.days.forEach((day, index) => {
      if ((day.start === null) !== (day.end === null))
        ctx.addIssue({
          code: "custom",
          path: ["days", index, day.start === null ? "start" : "end"],
          message: "required",
        });
    });
    const built = buildEventDays(
      bounds.startsAt,
      bounds.endsAt,
      value.timezone,
      value.days,
      A.maxDays,
    );
    if (!built.ok)
      for (const index of built.invalid)
        ctx.addIssue({ code: "custom", path: ["days", index, "end"], message: "dayHours" });
  });

const programItem = z.object({
  time: timeSchema,
  title: z.string().trim().min(1).max(A.programTitleMaxLength),
  speaker: optionalText(A.programSpeakerMaxLength),
  description: optionalText(A.programDescriptionMaxLength),
});
const programmeText = z
  .object({
    program: z.array(programItem).max(A.programMaxItems).optional().default([]),
    targetAudience: optionalText(A.audienceMaxLength),
  })
  .optional();
export const programmeStepSchema = z.object({
  step: z.literal("programme"),
  eventId: z.uuid(),
  translations: z.object({ fr: programmeText, ar: programmeText, en: programmeText }),
});

/**
 * One translation (not the content language): its text, audience and programme in one
 * save. Emptied entirely, the translation is removed; once started it needs a title.
 */
export const translationStepSchema = z
  .object({
    step: z.literal("translation"),
    eventId: z.uuid(),
    locale: localeSchema,
    title: optionalText(A.titleMaxLength),
    summary: optionalText(A.summaryMaxLength),
    description: optionalText(A.descriptionMaxLength),
    targetAudience: optionalText(A.audienceMaxLength),
    program: z.array(programItem).max(A.programMaxItems).optional().default([]),
  })
  .superRefine((value, ctx) => {
    const started =
      value.summary || value.description || value.targetAudience || value.program.length;
    if (!value.title && started)
      ctx.addIssue({ code: "custom", path: ["title"], message: "required" });
  });

export const registrationStepSchema = z
  .object({
    step: z.literal("registration"),
    eventId: z.uuid(),
    opensDate: optionalDate,
    opensTime: optionalTime,
    closesDate: optionalDate,
    closesTime: optionalTime,
    entryType: z.enum(["free", "paid"]),
    priceText: optionalText(A.priceTextMaxLength),
    limitCapacity: flag,
    capacity: optionalNumber(z.number().int().min(1).max(A.maxCapacity)),
    showRegisteredCount: flag,
  })
  .superRefine((value, ctx) => {
    for (const [date, time] of [
      ["opensDate", "opensTime"],
      ["closesDate", "closesTime"],
    ] as const)
      if ((value[date] === null) !== (value[time] === null))
        ctx.addIssue({
          code: "custom",
          path: [value[date] === null ? date : time],
          message: "required",
        });
    // Same zone on both sides: local date-times compare as text.
    if (
      value.opensDate &&
      value.opensTime &&
      value.closesDate &&
      value.closesTime &&
      `${value.opensDate}T${value.opensTime}` > `${value.closesDate}T${value.closesTime}`
    )
      ctx.addIssue({ code: "custom", path: ["closesDate"], message: "dateOrder" });
    if (value.entryType === "paid" && (!value.limitCapacity || value.capacity === null))
      ctx.addIssue({ code: "custom", path: ["capacity"], message: "paidCapacity" });
    else if (value.limitCapacity && value.capacity === null)
      ctx.addIssue({ code: "custom", path: ["capacity"], message: "required" });
  });

export const mediaStepSchema = z.object({
  step: z.literal("media"),
  eventId: z.uuid(),
  /** Browser-sent public ID; the action verifies the asset before saving it. */
  coverPublicId: z
    .string()
    .max(200)
    .optional()
    .transform((value) => value || null),
  websiteUrl: httpsUrl,
});

export const sponsorsStepSchema = z.object({
  step: z.literal("sponsors"),
  eventId: z.uuid(),
  seekingSponsors: flag,
  sponsorContactName: optionalText(A.sponsorNameMaxLength),
  sponsorContactEmail: z
    .union([z.literal(""), z.string().trim().toLowerCase().max(254).pipe(z.email())])
    .optional()
    .transform((value) => value || null),
});

/* ── Registration questions ─────────────────────────────────────────────────────── */

const Q = REGISTRATION_QUESTIONS;
/** Text per locale; empty translations are dropped. */
const localizedText = (max: number) =>
  z
    .object({
      fr: z.string().trim().max(max).optional(),
      ar: z.string().trim().max(max).optional(),
      en: z.string().trim().max(max).optional(),
    })
    .optional()
    .transform(
      (text) =>
        Object.fromEntries(
          Object.entries(text ?? {}).filter(([, value]) => value),
        ) as LocalizedText,
    );
const questionInput = z
  .object({
    id: z.uuid(),
    kind: z.enum(QUESTION_KINDS),
    label: localizedText(Q.labelMaxLength),
    helpText: localizedText(Q.helpTextMaxLength),
    options: z
      .array(z.object({ id: z.uuid(), label: localizedText(Q.optionMaxLength) }))
      .max(Q.maxOptions * 2)
      .optional()
      .default([]),
    isRequired: flag,
    archived: flag,
  })
  // Only choices keep options (a question changed to text drops them).
  .transform((question) => ({
    ...question,
    options: hasOptions(question.kind) ? question.options : [],
  }));

/**
 * The questions step: the profile fields shared (switches) and the custom questions in
 * order. What may change once people registered is checked by the action
 * (`questionEditIssues`), which knows the saved questions.
 */
export const questionsStepSchema = z
  .object({
    step: z.literal("questions"),
    eventId: z.uuid(),
    contentLocale: localeSchema,
    profileFields: z
      .object(
        Object.fromEntries(PROFILE_FIELDS.map((field) => [field, flag])) as Record<
          (typeof PROFILE_FIELDS)[number],
          typeof flag
        >,
      )
      .optional()
      .transform((fields) => PROFILE_FIELDS.filter((field) => fields?.[field])),
    questions: z.array(questionInput).max(Q.maxStoredQuestions).optional().default([]),
  })
  .superRefine((value, ctx) => {
    for (const issue of questionListIssues(value.questions, value.contentLocale))
      ctx.addIssue({ code: "custom", path: ["questions", ...issue.path], message: issue.key });
  });
export type QuestionsStepInput = z.infer<typeof questionsStepSchema>;

export const eventIdSchema = z.object({ eventId: z.uuid() });
export const cancelEventSchema = z.object({
  eventId: z.uuid(),
  reason: z
    .string()
    .trim()
    .min(1, { error: "required" })
    .min(A.cancelReasonMinLength)
    .max(A.cancelReasonMaxLength),
  confirm: z.literal(true, { error: "mustAccept" }),
});

// An administrator's moderation decision; whether it applies is `canDecideEvent` (lib/moderation).
const moderationReasonSchema = z
  .string()
  .trim()
  .min(1, { error: "required" })
  .min(ADMIN.reasonMinLength)
  .max(ADMIN.reasonMaxLength);
/** Each check is ticked by the administrator after looking: nothing is published unchecked. */
const checked = z.literal(true, { error: "mustCheck" });
export const eventDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    eventId: z.uuid(),
    decision: z.literal("publish"),
    checkOrganizer: checked,
    checkDate: checked,
    checkVenue: checked,
    // The form always sends the box; publishing does not use it.
    reason: z.string().max(ADMIN.reasonMaxLength).optional(),
  }),
  z.object({
    eventId: z.uuid(),
    decision: z.literal("confirm"),
    reason: z.string().max(ADMIN.reasonMaxLength).optional(),
  }),
  z.object({
    eventId: z.uuid(),
    decision: z.enum(["return", "unpublish", "cancel"]),
    reason: moderationReasonSchema,
  }),
]);
export type EventDecisionInput = z.infer<typeof eventDecisionSchema>;

/* ── Events added by the platform (administrators) ──────────────────────────────── */

const sourceFields = {
  sourceLabel: z.string().trim().min(1).max(A.sourceLabelMaxLength),
  sourceUrl: httpsUrl,
  organizerName: optionalText(A.organizerNameMaxLength),
  organizerWebsiteUrl: httpsUrl,
};

/** An administrator's first save of an event with no registered organizer: its source is required. */
export const createSeededEventSchema = z
  .object({
    step: z.literal("create_seeded"),
    contentLocale: localeSchema,
    title: z.string().trim().min(1).max(A.titleMaxLength),
    ...range,
    ...sourceFields,
  })
  .superRefine(checkRange);

/** The source line and the unregistered organizer of an added event. */
export const seededDetailsSchema = z.object({ eventId: z.uuid(), ...sourceFields });

export { EDITOR_STEPS, type EditorStep } from "./lib/editor-steps";

/** One save of the editor: the first one creates the draft, the others save one step. */
export const saveEventDraftSchema = z.discriminatedUnion("step", [
  createEventSchema,
  createSeededEventSchema,
  basicsStepSchema,
  scheduleStepSchema,
  programmeStepSchema,
  registrationStepSchema,
  mediaStepSchema,
  sponsorsStepSchema,
  questionsStepSchema,
  translationStepSchema,
]);
export type SaveEventDraftInput = z.infer<typeof saveEventDraftSchema>;
/** What one editor section saves (each step of the editor holds one or more). */
export type EditorSection = Exclude<SaveEventDraftInput["step"], "create" | "create_seeded">;
