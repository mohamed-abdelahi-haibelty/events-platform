import "server-only";

import { and, eq, exists, ne } from "drizzle-orm";
import type { Database } from "@/db";
import { cardTemplateReviews } from "@/db/schema/card-template-reviews";
import { cardTemplates } from "@/db/schema/card-templates";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { writeAudit } from "@/lib/audit";
import { AppError } from "@/lib/errors/app-error";
import type { z } from "zod";
import type { saveCardTemplateSchema } from "./schemas";

export async function saveCardTemplate(
  db: Database,
  input: z.infer<typeof saveCardTemplateSchema>,
  actorId: string,
) {
  return db.transaction(async (tx) => {
    const { config, id, name, organizerId } = input;
    if ((config.kind === "standard") !== (organizerId === null))
      throw new AppError("VALIDATION_FAILED");

    let templateId: string;
    if (id) {
      const [current] = await tx
        .select({
          id: cardTemplates.id,
          kind: cardTemplates.kind,
          organizerId: cardTemplates.organizerId,
          status: cardTemplates.status,
        })
        .from(cardTemplates)
        .where(eq(cardTemplates.id, id))
        .limit(1)
        .for("update");
      if (!current || current.kind !== config.kind || current.organizerId !== organizerId)
        throw new AppError("NOT_FOUND");
      if (current.kind === "custom" && current.status !== "draft")
        throw new AppError("INVALID_TRANSITION");
      const [pending] = await tx
        .select({ id: cardTemplateReviews.id })
        .from(cardTemplateReviews)
        .where(
          and(eq(cardTemplateReviews.templateId, id), eq(cardTemplateReviews.status, "pending")),
        )
        .limit(1);
      if (pending) throw new AppError("INVALID_TRANSITION");
      await tx.update(cardTemplates).set({ name, config }).where(eq(cardTemplates.id, id));
      templateId = id;
    } else {
      if (!organizerId) throw new AppError("INVALID_TRANSITION");
      const [owner] = await tx
        .select({ id: organizers.id })
        .from(organizers)
        .where(
          and(
            eq(organizers.id, organizerId),
            eq(organizers.status, "approved"),
            exists(
              tx
                .select({ id: events.id })
                .from(events)
                .where(
                  and(
                    eq(events.organizerId, organizers.id),
                    eq(events.customCardEnabled, true),
                    ne(events.status, "cancelled"),
                  ),
                ),
            ),
          ),
        )
        .limit(1);
      if (!owner) throw new AppError("NOT_FOUND");
      const [created] = await tx
        .insert(cardTemplates)
        .values({ kind: "custom", organizerId, name, config })
        .returning({ id: cardTemplates.id });
      if (!created) throw new Error("Template insert returned no row");
      templateId = created.id;
    }

    await writeAudit(tx, {
      actorId,
      actorRole: "admin",
      action: id ? "card_template.edited" : "card_template.created",
      entityType: "card_template",
      entityId: templateId,
    });
    return { id: templateId };
  });
}
