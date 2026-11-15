import { differenceInYears, isValid, parseISO } from "date-fns";
import { z } from "zod";
import { LOCALES, TAXONOMY } from "@/lib/config";
import { phoneSchema } from "./lib/phone";

const nameSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^\p{L}[\p{L}\p{M}]*(?:[ '\u2019-][\p{L}\p{M}]+)*$/u, { error: "invalid" });
/** Ages a profile accepts, in whole years. */
export const PROFILE_AGE = { min: 13, max: 120 } as const;
const birthDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "invalidDate" })
  .refine(
    (value) => {
      const date = parseISO(value);
      const age = differenceInYears(new Date(), date);
      return isValid(date) && age >= PROFILE_AGE.min && age <= PROFILE_AGE.max;
    },
    { error: "invalidDate" },
  );
export const profileSchema = z.object({
  firstName: nameSchema,
  lastName: nameSchema,
  birthDate: birthDateSchema,
  phone: phoneSchema,
  cityId: z.uuid(),
});
export type ProfileValues = z.infer<typeof profileSchema>;
export const interestsSchema = z.object({
  domainIds: z
    .array(z.uuid())
    .max(TAXONOMY.maxEntriesPerList)
    .transform((ids) => [...new Set(ids)]),
});
export const preferencesSchema = z.object({
  locale: z.enum(LOCALES),
  remindersEnabled: z.boolean(),
});
export const requestEmailChangeSchema = z.object({
  newEmail: z.email().trim().toLowerCase().max(254),
});
export const verifyEmailChangeSchema = requestEmailChangeSchema.extend({
  code: z.string().regex(/^\d{6}$/),
});
