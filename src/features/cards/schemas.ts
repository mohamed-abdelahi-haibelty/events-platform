import { z } from "zod";

import { cardDesignSchema } from "./lib/template";

export const saveCardTemplateSchema = z.strictObject({
  id: z.uuid().nullable(),
  organizerId: z.uuid().nullable(),
  name: z.string().trim().min(1).max(100),
  config: cardDesignSchema,
});
