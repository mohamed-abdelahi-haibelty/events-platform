import { z } from "zod";
import { phoneSchema } from "@/features/profile/lib/phone";
import { ADMIN, ORGANIZER } from "@/lib/config";

export const ORGANIZER_TYPES = [
  "company",
  "association",
  "public_body",
  "school",
  "individual",
  "other",
] as const;
export type OrganizerType = (typeof ORGANIZER_TYPES)[number];

/** Empty text means "none"; a value must be an https address. */
const websiteSchema = z
  .union([z.literal(""), z.url({ protocol: /^https$/, hostname: z.regexes.domain }).max(500)])
  .optional()
  .transform((value) => value || null);
/** Browser-sent public ID; the action verifies the asset itself before saving it. */
const publicIdSchema = z.string().max(200);

const profileFields = {
  name: z.string().trim().min(2).max(ORGANIZER.nameMaxLength),
  organizationType: z.enum(ORGANIZER_TYPES, { error: "required" }),
  description: z
    .string()
    .trim()
    .min(1)
    .min(ORGANIZER.descriptionMinLength)
    .max(ORGANIZER.descriptionMaxLength),
  websiteUrl: websiteSchema,
  contactEmail: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  contactPhone: phoneSchema,
  cityId: z.uuid({ error: "required" }),
  logoPublicId: publicIdSchema.optional().transform((value) => value || null),
};

export const organizerApplicationSchema = z.object({
  ...profileFields,
  documents: z
    .array(publicIdSchema)
    .min(ORGANIZER.minDocuments, { error: "required" })
    .max(ORGANIZER.maxDocuments)
    .refine((ids) => new Set(ids).size === ids.length, { error: "invalid" }),
  declaration: z.literal(true, { error: "mustAccept" }),
  turnstileToken: z.string().max(2048),
});
export type OrganizerApplication = z.infer<typeof organizerApplicationSchema>;

/**
 * Settings of an approved organizer: its public profile fields, except the name, which
 * the team verified (a new name goes through `organizerNameRequestSchema`).
 */
const { name: verifiedName, ...settingsFields } = profileFields;
export const organizerProfileSchema = z.object({ organizerId: z.uuid(), ...settingsFields });

/** A verified organizer asks for a new name; it is shown once an administrator accepts it. */
export const organizerNameRequestSchema = z.object({
  organizerId: z.uuid(),
  name: verifiedName,
  reason: z.string().trim().min(1, { error: "required" }).max(ORGANIZER.nameReasonMaxLength),
});

/** An administrator's decision on an organizer; whether it applies is `canDecide` (lib/decision). */
// Shown to the applicant (refusal) and kept in the audit log.
const decisionReasonSchema = z
  .string()
  .trim()
  .min(1, { error: "required" })
  .min(ADMIN.reasonMinLength)
  .max(ADMIN.reasonMaxLength);

export const organizerDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    organizerId: z.uuid(),
    decision: z.literal("approve"),
    // The form always sends the box; approving does not use it.
    reason: z.string().max(ADMIN.reasonMaxLength).optional(),
  }),
  z.object({
    organizerId: z.uuid(),
    decision: z.enum(["reject", "suspend", "reinstate"]),
    reason: decisionReasonSchema,
  }),
]);
export type OrganizerDecisionInput = z.infer<typeof organizerDecisionSchema>;

/** An administrator's decision on a name change; a refusal needs its reason. */
export const organizerNameDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    requestId: z.uuid(),
    decision: z.literal("approve"),
    reason: z.string().max(ADMIN.reasonMaxLength).optional(),
  }),
  z.object({ requestId: z.uuid(), decision: z.literal("refuse"), reason: decisionReasonSchema }),
]);
