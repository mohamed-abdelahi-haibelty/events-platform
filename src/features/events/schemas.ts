import { z } from "zod";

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
