import { z } from "zod";

import { CARD_ARTWORK } from "@/lib/config";

const hexColor = z.string().regex(/^[\da-f]{6}$/i);

/** The three statements an organizer confirms before an artwork is sent. */
export const artworkConfirmationsSchema = z.strictObject({
  plate: z.literal(true),
  noCodes: z.literal(true),
  rights: z.literal(true),
});

const eventId = z.uuid();

export const submitCardArtworkSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("artwork"),
    eventId,
    artworkPublicId: z.string().max(200),
    plate: z.strictObject({
      style: z.enum(["white", "ink", "accent"]),
      accent: hexColor.optional(),
    }),
    fields: z.strictObject({
      dateTime: z.boolean(),
      freeLine: z.string().trim().max(CARD_ARTWORK.freeLineMax).optional(),
    }),
    qrSizeMm: z.number().int().min(CARD_ARTWORK.qrMinMm).max(CARD_ARTWORK.qrMaxMm),
    confirmations: artworkConfirmationsSchema,
  }),
  z.strictObject({
    kind: z.literal("brief"),
    eventId,
    logoPublicId: z.string().max(200).nullable(),
    colors: z.tuple([hexColor, hexColor]),
    note: z.string().trim().max(CARD_ARTWORK.noteMax),
  }),
]);
export type SubmitCardArtworkInput = z.infer<typeof submitCardArtworkSchema>;

export const artworkEventSchema = z.strictObject({ eventId });
export const artworkSubmissionSchema = z.strictObject({ submissionId: z.uuid() });
