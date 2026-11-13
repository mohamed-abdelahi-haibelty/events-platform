import { z } from "zod";
import { AUTH } from "@/lib/config";

const emailSchema = z
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());
export const requestCodeSchema = z.object({
  email: emailSchema,
  turnstileToken: z.string().min(1).max(2048),
});
export const verifyCodeSchema = z.object({
  email: emailSchema,
  next: z.string().max(2048).optional(),
  code: z.string().length(AUTH.codeLength).regex(/^\d+$/),
});
