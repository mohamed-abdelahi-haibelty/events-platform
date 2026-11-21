import { z } from "zod";

import { ADMIN } from "@/lib/config";

import { cardDesignSchema } from "./lib/template";

export const saveCardTemplateSchema = z.strictObject({
  id: z.uuid().nullable(),
  organizerId: z.uuid().nullable(),
  name: z.string().trim().min(1).max(100),
  config: cardDesignSchema,
});

export const templateAssignmentSchema = z.strictObject({
  eventId: z.uuid(),
  templateId: z.uuid(),
});

const reviewFields = { eventId: z.uuid(), reviewId: z.uuid() };
export const templateDecisionSchema = z.discriminatedUnion("decision", [
  z.strictObject({ ...reviewFields, decision: z.literal("approve") }),
  z.strictObject({
    ...reviewFields,
    decision: z.literal("request_changes"),
    comment: z.string().trim().min(1).max(ADMIN.reasonMaxLength),
  }),
]);
