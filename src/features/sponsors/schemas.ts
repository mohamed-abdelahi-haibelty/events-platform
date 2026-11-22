import { z } from "zod";

import { SPONSOR_INQUIRIES } from "@/lib/config";

import { toPlainLine, toPlainMessage } from "./lib/plain-text";

export const INQUIRY_STATUSES = ["new", "read", "replied", "archived"] as const;
export const inquiryStatusSchema = z.enum(INQUIRY_STATUSES);
export type InquiryStatus = z.infer<typeof inquiryStatusSchema>;

const line = (max: number) =>
  z
    .string()
    .transform(toPlainLine)
    .pipe(z.string().min(1, { error: "required" }).max(max));

/**
 * The public sponsor form. Shared by the browser and the action; the action replaces
 * `phone` with the full phone parser (kept out of the public page's JavaScript).
 * `website` is a honeypot: people never see it, so a value means a robot.
 */
export const sponsorInquiryFormSchema = z.object({
  eventId: z.uuid(),
  name: line(SPONSOR_INQUIRIES.nameMaxLength),
  company: line(SPONSOR_INQUIRIES.companyMaxLength),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, { error: "required" })
    .max(SPONSOR_INQUIRIES.emailMaxLength)
    .pipe(z.email({ error: "invalidEmail" })),
  phone: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((value) => value || null),
  message: z
    .string()
    .transform(toPlainMessage)
    .pipe(
      z
        .string()
        .min(1, { error: "required" })
        .min(SPONSOR_INQUIRIES.messageMinLength)
        .max(SPONSOR_INQUIRIES.messageMaxLength),
    ),
  website: z
    .string()
    .max(200)
    .optional()
    .transform((value) => value ?? ""),
  turnstileToken: z.string().max(2048),
});

/** An organizer moves an inquiry of one of their events to another status. */
export const inquiryStatusChangeSchema = z.object({
  inquiryId: z.uuid(),
  status: inquiryStatusSchema,
});
