"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { cardTemplates } from "@/db/schema/card-templates";
import { requireAdmin } from "@/lib/authz";
import { verifyUpload } from "@/lib/cloudinary/server";
import { fail, ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";
import { cardTemplateConfigSchema } from "./lib/template";
import { saveCardTemplateSchema, templateIdSchema } from "./schemas";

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

export const duplicateCardTemplateAction = createSafeAction({
  name: "cards.duplicate-template",
  schema: templateIdSchema,
  guard: requireAdmin,
  async handler({ templateId }, { userId, locale }) {
    if (!userId) throw new Error("Guarded action without a user");
    const [{ db }, { duplicateCardTemplate }, { getTranslations }] = await Promise.all([
      import("@/db"),
      import("./template-service"),
      import("next-intl/server"),
    ]);
    const source = await db.query.cardTemplates.findFirst({
      columns: { name: true },
      where: eq(cardTemplates.id, templateId),
    });
    if (!source) return fail("NOT_FOUND");
    const t = await getTranslations({ locale, namespace: "cardTemplates" });
    return ok(
      await duplicateCardTemplate(db, templateId, t("copyName", { name: source.name }), userId),
    );
  },
});

export const restoreStandardCardAction = createSafeAction({
  name: "cards.restore-standard",
  schema: z.strictObject({}),
  guard: requireAdmin,
  async handler(_input, { userId }) {
    if (!userId) throw new Error("Guarded action without a user");
    const [{ db }, { restoreStandardCard }] = await Promise.all([
      import("@/db"),
      import("./template-service"),
    ]);
    await restoreStandardCard(db, userId);
    return ok(null);
  },
});
