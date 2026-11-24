"use server";

import { eq } from "drizzle-orm";
import { cardTemplates } from "@/db/schema/card-templates";
import { requireAdmin } from "@/lib/authz";
import { verifyUpload } from "@/lib/cloudinary/server";
import { ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";
import { cardTemplateConfigSchema } from "./lib/template";
import { saveCardTemplateSchema } from "./schemas";

export const saveCardTemplateAction = createSafeAction({
  name: "cards.save-template",
  schema: saveCardTemplateSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    if (!userId) throw new Error("Guarded action without a user");
    const [{ db }, { saveCardTemplate }] = await Promise.all([
      import("@/db"),
      import("./template-service"),
    ]);
    if (input.config.artworkPublicId) {
      const current = input.id
        ? await db.query.cardTemplates.findFirst({
            columns: { config: true },
            where: eq(cardTemplates.id, input.id),
          })
        : undefined;
      const config = cardTemplateConfigSchema.safeParse(current?.config).data;
      const attached = config && "artworkPublicId" in config ? config.artworkPublicId : undefined;
      const verified = await verifyUpload(
        "card_artwork",
        input.config.artworkPublicId,
        userId,
        attached,
      );
      if (!verified.ok) return verified;
    }
    return ok(await saveCardTemplate(db, input, userId));
  },
});
