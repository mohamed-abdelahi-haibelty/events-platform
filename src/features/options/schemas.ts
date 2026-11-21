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

/** "Yes"/"no" posted by a checkbox or a hidden input. */
const flag = z
  .union([z.boolean(), z.enum(["true", "false", "on"]).transform((value) => value !== "false")])
  .optional()
  .transform((value) => value ?? false);

/** An organizer asks for an option, with an optional note (attendance, dates). */
export const requestOptionSchema = z.object({
  eventId: z.uuid(),
  option: z.enum(PAID_OPTIONS),
  note: optionalText(OPTIONS.requestNoteMaxLength),
});

/** The organizer's answer to a quote, or the withdrawal of their request. */
export const organizerOptionDecisionSchema = z.object({
  eventId: z.uuid(),
  requestId: z.uuid(),
  decision: z.enum(["accept", "decline", "cancel"]),
});

/** An administrator's quote. The amount is typed as shown ("15 000"), stored in minor units. */
export const sendQuoteSchema = z.object({
  requestId: z.uuid(),
  amount: z
    .string()
    .trim()
    .min(1, { error: "required" })
    .transform((value, context) => {
      const minor = parseAmount(value);
      if (minor === null) {
        context.addIssue({ code: "custom", message: "invalid" });
        return z.NEVER;
      }
      return minor;
    }),
  currency: z.enum(OPTIONS.currencies).default(OPTIONS.currencies[0]),
  validUntil: z
    .union([z.iso.date(), z.literal("")])
    .optional()
    .transform((value) => value || null),
  note: optionalText(OPTIONS.quoteNoteMaxLength),
});

/** The offline payment: its date, how it was paid and the agency's invoice number. */
export const recordPaymentSchema = z.object({
  requestId: z.uuid(),
  paymentDate: z.iso.date({ error: "required" }),
  method: z.string().trim().min(1, { error: "required" }).max(OPTIONS.paymentMethodMaxLength),
  invoiceNumber: z
    .string()
    .trim()
    .min(1, { error: "required" })
    .max(OPTIONS.invoiceNumberMaxLength),
  /** Browser-sent public ID; the action verifies the asset before saving it. */
  invoicePublicId: z
    .string()
    .max(200)
    .optional()
    .transform((value) => value || null),
  /** Activate the option in the same step. */
  activate: flag,
});

/** Activation, cancellation (reason required) or deactivation (reason required). */
export const adminOptionDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    requestId: z.uuid(),
    decision: z.literal("activate"),
    reason: z.string().max(ADMIN.reasonMaxLength).optional(),
  }),
  z.object({ requestId: z.uuid(), decision: z.literal("cancel"), reason: reasonSchema }),
  z.object({ requestId: z.uuid(), decision: z.literal("deactivate"), reason: reasonSchema }),
]);
