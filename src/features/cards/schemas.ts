import { z } from "zod";

import { ADMIN } from "@/lib/config";

import { cardDesignSchema } from "./lib/template";

export const saveCardTemplateSchema = z
  .strictObject({
    id: z.uuid().nullable(),
    organizerId: z.uuid().nullable(),
    name: z.string().trim().min(1).max(100),
    config: cardDesignSchema,
    /** A new draft made from an organizer's brief: the brief is then "in preparation". */
    submissionId: z.uuid().nullable().optional(),
  })
  .superRefine(({ config, organizerId }, ctx) => {
    // Shown under the organizer field with the other errors, before any request.
    if (config.kind === "custom" && organizerId === null)
      ctx.addIssue({ code: "custom", path: ["organizerId"], message: "required" });
  });

const eventChoice = z.uuid({ error: "chooseEvent" });

export const templateAssignmentSchema = z.strictObject({
  eventId: eventChoice,
  templateId: z.uuid(),
});

/** An approved design put on several events of its organizer at once. */
export const templateEventsSchema = z.strictObject({
  templateId: z.uuid(),
  eventIds: z.array(z.uuid()).min(1, { error: "chooseEvent" }).max(100),
});

export const templateIdSchema = z.strictObject({ templateId: z.uuid() });

const reviewFields = { eventId: z.uuid(), reviewId: z.uuid() };
export const templateDecisionSchema = z.discriminatedUnion("decision", [
  z.strictObject({ ...reviewFields, decision: z.literal("approve") }),
  z.strictObject({
    ...reviewFields,
    decision: z.literal("request_changes"),
    comment: z.string().trim().min(1).max(ADMIN.reasonMaxLength),
  }),
]);
