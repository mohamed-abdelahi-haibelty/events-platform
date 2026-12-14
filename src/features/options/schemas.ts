import { z } from "zod";

import { ADMIN, OPTIONS } from "@/lib/config";

import { parseAmount } from "./lib/quote";
import { PAID_OPTIONS } from "./lib/status";

/** Optional free text: an empty box is "nothing", never an empty string. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || null);

const reasonSchema = z
  .string()
  .trim()
  .min(1, { error: "required" })
  .min(ADMIN.reasonMinLength)
  .max(ADMIN.reasonMaxLength);

/** The callback number as typed in the browser (the server parses it fully). */
const typedPhone = z
  .string()
  .trim()
  .max(40)
  .optional()
  .transform((value) => value || null);

/**
 * The organizer's one-tap request, for one option or both. Nothing is required but the
 * choice: the event's facts travel with it, a number and a note are optional. This is
 * the browser schema; the action adds the full phone parser (kept out of the bundle).
 */
export const requestOptionsSchema = z.object({
  eventId: z.uuid(),
  options: z.array(z.enum(PAID_OPTIONS)).min(1).max(PAID_OPTIONS.length),
  phone: typedPhone,
  note: optionalText(OPTIONS.requestNoteMaxLength),
});

/** The organizer withdraws a request the agency has not activated yet. */
export const organizerOptionDecisionSchema = z.object({
  eventId: z.uuid(),
  requestId: z.uuid(),
  decision: z.literal("cancel"),
});

/** Optional amount typed as shown ("15 000"), stored in minor units. */
const optionalAmount = z
  .string()
  .trim()
  .optional()
  .transform((value, context) => {
    if (!value) return null;
    const minor = parseAmount(value);
    if (minor === null) {
      context.addIssue({ code: "custom", message: "invalid" });
      return z.NEVER;
    }
    return minor;
  });

/**
 * Activation after the deal agreed offline. What was agreed (amount, payment date and
 * method, invoice number and file) is recorded when the administrator has it.
 */
export const activateOptionSchema = z.object({
  requestId: z.uuid(),
  amount: optionalAmount,
  currency: z.enum(OPTIONS.currencies).default(OPTIONS.currencies[0]),
  paymentDate: z
    .union([z.iso.date(), z.literal("")])
    .optional()
    .transform((value) => value || null),
  method: optionalText(OPTIONS.paymentMethodMaxLength),
  invoiceNumber: optionalText(OPTIONS.invoiceNumberMaxLength),
  /** Browser-sent public ID; the action verifies the asset before saving it. */
  invoicePublicId: z
    .string()
    .max(200)
    .optional()
    .transform((value) => value || null),
});

/** Closing a request without a deal, or deactivation: a reason is required. */
export const adminOptionDecisionSchema = z.object({
  requestId: z.uuid(),
  decision: z.enum(["cancel", "deactivate"]),
  reason: reasonSchema,
});
