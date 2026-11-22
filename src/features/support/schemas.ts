import { z } from "zod";

import { SUPPORT } from "@/lib/config";
import { toPlainLine, toPlainMessage } from "@/features/sponsors/lib/plain-text";

import { SUPPORT_KINDS, SUPPORT_STATUSES } from "./lib/status";

export const supportKindSchema = z.enum(SUPPORT_KINDS);
export const supportStatusSchema = z.enum(SUPPORT_STATUSES);

/** The event select's "none in particular" choice. */
export const NO_EVENT = "none";

/** The owner select's "nobody" choice. */
export const NO_OWNER = "none";

/** An empty value (or the "none" choice) means no event. */
const optionalEvent = z
  .union([z.uuid(), z.literal(""), z.literal(NO_EVENT)])
  .optional()
  .transform((value) => (value && value !== NO_EVENT ? value : null));

const optionalText = (max: number, clean: (value: string) => string) =>
  z
    .string()
    .optional()
    .transform((value) => clean(value ?? ""))
    .pipe(z.string().max(max))
    .transform((value) => value || null);

/**
 * The organizer's request to the agency. Shared by the browser and the action; the
 * action also parses a phone contact with the full phone parser.
 */
export const supportRequestFormSchema = z
  .object({
    organizerId: z.uuid(),
    kind: supportKindSchema,
    eventId: optionalEvent,
    message: z
      .string()
      .transform(toPlainMessage)
      .pipe(
        z
          .string()
          .min(1, { error: "required" })
          .min(SUPPORT.messageMinLength)
          .max(SUPPORT.messageMaxLength),
      ),
    contactMethod: z.enum(["email", "phone"]),
    contactValue: z
      .string()
      .transform(toPlainLine)
      .pipe(z.string().min(1, { error: "required" }).max(SUPPORT.contactMaxLength)),
    preferredTime: optionalText(SUPPORT.preferredTimeMaxLength, toPlainLine),
  })
  .superRefine((value, ctx) => {
    if (value.contactMethod === "email" && !z.email().safeParse(value.contactValue).success)
      ctx.addIssue({ code: "custom", path: ["contactValue"], message: "invalidEmail" });
  });

/** An administrator moves a request along the pipeline. */
export const supportStatusChangeSchema = z.object({
  requestId: z.uuid(),
  status: supportStatusSchema,
});

/** An administrator gives the request an owner (an administrator), or none. */
export const supportAssignSchema = z.object({
  requestId: z.uuid(),
  assigneeId: z
    .string()
    .optional()
    .transform((value) => (value && value !== NO_OWNER ? value : null))
    .pipe(z.uuid().nullable()),
});

/** The administrator's notes: internal (admins only), public (the organizer sees it), follow-up. */
export const supportNotesSchema = z.object({
  requestId: z.uuid(),
  internalNotes: optionalText(SUPPORT.internalNotesMaxLength, toPlainMessage),
  publicNote: optionalText(SUPPORT.publicNoteMaxLength, toPlainMessage),
  followUpOn: z
    .union([z.iso.date(), z.literal("")])
    .optional()
    .transform((value) => value || null),
});
