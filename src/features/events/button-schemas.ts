import { z } from "zod";

import { phoneSchema } from "@/features/profile/lib/phone";

import { ctaSettingsIssues } from "./lib/cta-settings";
import { httpsUrl } from "./schemas";

// Separate from schemas.ts: the phone parser stays out of every bundle but this form's.
const optionalEmail = z
  .union([z.literal(""), z.string().trim().toLowerCase().max(254).pipe(z.email())])
  .optional()
  .transform((value) => value || null);
const optionalPhone = z
  .union([z.literal(""), phoneSchema])
  .optional()
  .transform((value) => value || null);

/** The event page's main button, set by an administrator on any event. */
export const eventButtonSchema = z
  .object({
    eventId: z.uuid(),
    ctaMode: z.enum(["register", "external_link", "contact", "none"]),
    ctaUrl: httpsUrl,
    contactEmail: optionalEmail,
    contactPhone: optionalPhone,
  })
  .superRefine((value, ctx) => {
    for (const issue of ctaSettingsIssues(value))
      if (issue === "url_required")
        ctx.addIssue({ code: "custom", path: ["ctaUrl"], message: "required" });
      else ctx.addIssue({ code: "custom", path: ["contactEmail"], message: "contactRequired" });
  });
export type EventButtonInput = z.infer<typeof eventButtonSchema>;
