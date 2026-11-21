"use server";

import { requireAdmin } from "@/lib/authz";
import { verifyUpload } from "@/lib/cloudinary/server";
import { ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";
import { saveCardTemplateSchema } from "./schemas";

export const saveCardTemplateAction = createSafeAction({
  name: "cards.save-template",
  schema: saveCardTemplateSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    if (!userId) throw new Error("Guarded action without a user");
    if (input.config.artworkPublicId) {
      const verified = await verifyUpload("card_artwork", input.config.artworkPublicId);
      if (!verified.ok) return verified;
    }
    const [{ db }, { saveCardTemplate }] = await Promise.all([
      import("@/db"),
      import("./template-service"),
    ]);
    return ok(await saveCardTemplate(db, input, userId));
  },
});
