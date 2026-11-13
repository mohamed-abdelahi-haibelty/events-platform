import { z } from "zod";
import { AUTH } from "@/lib/config";

const emailSchema = z
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());
export const requestCodeSchema = z.object({ email: emailSchema });
export const verifyCodeSchema = z.object({
  email: emailSchema,
  code: z.string().length(AUTH.codeLength).regex(/^\d+$/),
});
