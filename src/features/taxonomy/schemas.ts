import { z } from "zod";
import { TAXONOMY_KINDS } from "./lib/merge";
import { SLUG_MAX_LENGTH } from "./lib/slug";

export const taxonomyKindSchema = z.enum(TAXONOMY_KINDS);
const name = z.string().trim().min(1).max(120);
export const taxonomyItemSchema = z.object({ kind: taxonomyKindSchema, id: z.uuid() });
export const saveTaxonomySchema = taxonomyItemSchema.partial({ id: true }).extend({
  nameFr: name,
  nameAr: name,
  nameEn: name,
  slug: z.union([
    z.literal(""),
    z
      .string()
      .max(SLUG_MAX_LENGTH)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  ]),
  position: z
    .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
    .pipe(z.number().int().min(0).max(2147483647)),
  isActive: z.boolean(),
});

export const mergeTaxonomySchema = z.object({
  kind: taxonomyKindSchema,
  sourceId: z.uuid(),
  targetId: z.uuid(),
});
