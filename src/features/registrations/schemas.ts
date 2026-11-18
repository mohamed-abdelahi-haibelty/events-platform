import { z } from "zod";

import { PRIVACY_POLICY_VERSION, REGISTRATION_QUESTIONS as Q } from "@/lib/config";

import { NAME_FIELDS, PROFILE_FIELDS } from "./lib/questions";

const id = z.string().min(1).max(64);

/**
 * A registration as the client sends it. Answers are only bounded here; the service
 * checks them against the event's questions (`buildAnswerSchema`). The consent part is
 * what the participant saw and accepted: the policy version and the field list.
 */
export const registerSchema = z.object({
  eventId: z.uuid(),
  answers: z
    .record(id, z.union([z.string().max(Q.longAnswerMaxLength), z.array(id).max(Q.maxOptions)]))
    .refine((answers) => Object.keys(answers).length <= Q.maxQuestions, { error: "invalid" })
    .default({}),
  consent: z.object({
    policyVersion: z.literal(PRIVACY_POLICY_VERSION, { error: "mustAccept" }),
    fields: z
      .array(z.enum([...NAME_FIELDS, ...PROFILE_FIELDS]))
      .max(NAME_FIELDS.length + PROFILE_FIELDS.length),
  }),
});
export type RegisterInput = z.infer<typeof registerSchema>;

/** A card link token: 128 random bits in base64url (`generateCardToken`). */
export const cardTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

/** The registration to cancel: by id (account lists) or by card link token (card page, email). */
export const cancelRegistrationSchema = z.union([
  z.object({ registrationId: z.uuid() }),
  z.object({ cardToken: cardTokenSchema }),
]);
