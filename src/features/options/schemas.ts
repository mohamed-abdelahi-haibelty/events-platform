import { z } from "zod";

import { agencyToday } from "@/lib/agency-day";
import { ADMIN, OPTIONS } from "@/lib/config";

import { CALL_OUTCOMES } from "./lib/calls";
import { parseAmount, typedCurrency } from "./lib/quote";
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

const optionalDay = z
  .union([z.iso.date(), z.literal("")])
  .optional()
  .transform((value) => value || null);

/** What was agreed with the organizer, every part optional, as the form sends it. */
const dealFields = {
  amount: z.string().trim().max(60).optional(),
  currency: z.enum(OPTIONS.currencies).default(OPTIONS.currencies[0]),
  /** The payment was received, so it is never a day to come. */
  paymentDate: optionalDay.refine((day) => day === null || day <= agencyToday(), {
    error: "futureDate",
  }),
  method: optionalText(OPTIONS.paymentMethodMaxLength),
  invoiceNumber: optionalText(OPTIONS.invoiceNumberMaxLength),
  /** Browser-sent public ID; the action verifies the asset before saving it. */
  invoicePublicId: z
    .string()
    .max(200)
    .optional()
    .transform((value) => value || null),
};

/** The typed amount in minor units; a currency typed beside it wins over the select. */
function withAmount<T extends { amount?: string | undefined; currency: string }>(
  { amount: typed, ...rest }: T,
  context: z.core.$RefinementCtx,
) {
  const amount = typed ? parseAmount(typed) : null;
  if (typed && amount === null) {
    context.addIssue({ code: "custom", message: "invalidAmount", path: ["amount"] });
    return z.NEVER;
  }
  return { ...rest, amount, currency: typedCurrency(typed ?? "") ?? rest.currency };
}

/**
 * Activation after the deal agreed offline. What was agreed (amount, payment date and
 * method, invoice number and file) is recorded when the administrator has it.
 */
export const activateOptionSchema = z
  .object({ requestId: z.uuid(), ...dealFields })
  .transform(withAmount);

/** The deal of an active option, completed or corrected: an emptied field is cleared. */
export const updateOptionDealSchema = activateOptionSchema;

/** What came of a call, with a note and the day to call again when there are some. */
export const logOptionCallSchema = z
  .object({
    requestId: z.uuid(),
    outcome: z.enum(CALL_OUTCOMES),
    note: optionalText(OPTIONS.callNoteMaxLength),
    followUpOn: optionalDay.refine((day) => day === null || day >= agencyToday(), {
      error: "pastDate",
    }),
  })
  .refine(({ outcome, note }) => outcome !== "note" || note !== null, {
    error: "required",
    path: ["note"],
  });

/** Closing a request without a deal, or deactivation: a reason is required. */
export const adminOptionDecisionSchema = z.object({
  requestId: z.uuid(),
  decision: z.enum(["cancel", "deactivate"]),
  reason: reasonSchema,
});
