import { parsePhoneNumberFromString } from "libphonenumber-js/min";
import { z } from "zod";
import { DEFAULT_COUNTRY_CODE } from "@/lib/config";

/** A phone number in any common notation, stored as E.164 (local numbers default to Mauritania). */
export const phoneSchema = z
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

/** A stored (E.164) number grouped for reading, e.g. "+222 36 00 00 01"; unknown formats as stored. */
export function formatPhoneForDisplay(phone: string) {
  return parsePhoneNumberFromString(phone)?.formatInternational() ?? phone;
}
