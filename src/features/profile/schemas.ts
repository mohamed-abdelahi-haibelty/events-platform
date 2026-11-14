import { parsePhoneNumberFromString } from "libphonenumber-js/min";
import { differenceInYears, isValid, parseISO } from "date-fns";
import { z } from "zod";
import { DEFAULT_COUNTRY_CODE, LOCALES, TAXONOMY } from "@/lib/config";

const nameSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^\p{L}[\p{L}\p{M}]*(?:[ '\u2019-][\p{L}\p{M}]+)*$/u, { error: "invalid" });
const birthDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "invalidDate" })
  .refine(
    (value) => {
      const date = parseISO(value);
      const age = differenceInYears(new Date(), date);
      return isValid(date) && age >= 13 && age <= 120;
    },
    { error: "invalidDate" },
  );
const phoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .transform((value, ctx) => {
    const phone = parsePhoneNumberFromString(value.replace(/^00/, "+"), {
      defaultCountry: DEFAULT_COUNTRY_CODE,
      extract: false,
    });
    if (!phone?.isValid() || phone.ext) {
      ctx.addIssue({ code: "custom", message: "invalidPhone" });
      return z.NEVER;
    }
    return phone.number;
  });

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
