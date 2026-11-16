import { z } from "zod";

import { ADMIN, CLAIMS } from "@/lib/config";

/** An organizer's claim: why the event is theirs, and optionally one private document. */
export const submitClaimSchema = z.object({
  eventId: z.uuid(),
  message: z
    .string()
    .trim()
    .min(1, { error: "required" })
    .min(CLAIMS.messageMinLength)
    .max(CLAIMS.messageMaxLength),
  /** Browser-sent public ID; the action verifies the asset before saving it. */
  evidencePublicId: z
    .string()
    .max(200)
    .optional()
    .transform((value) => value || null),
});

const reasonSchema = z
  .string()
  .trim()
  .min(1, { error: "required" })
  .min(ADMIN.reasonMinLength)
  .max(ADMIN.reasonMaxLength);
/** "Yes"/"no" posted by a checkbox or a hidden input. */
const flag = z
  .union([z.boolean(), z.enum(["true", "false", "on"]).transform((value) => value !== "false")])
  .optional()
  .transform((value) => value ?? false);

/**
 * An administrator's decision on a claim. Approving may also switch the main button to
 * "register" (the administrator's choice); refusing needs a reason for the organizer.
 */
export const claimDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    claimId: z.uuid(),
    decision: z.literal("approve"),
    switchToRegister: flag,
    reason: z.string().max(ADMIN.reasonMaxLength).optional(),
  }),
  z.object({
    claimId: z.uuid(),
    decision: z.literal("reject"),
    switchToRegister: flag,
    reason: reasonSchema,
  }),
]);
export type ClaimDecisionInput = z.infer<typeof claimDecisionSchema>;
