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
