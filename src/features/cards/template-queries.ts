import "server-only";

import { and, asc, eq, exists } from "drizzle-orm";

import { cardTemplates } from "@/db/schema/card-templates";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { requireAdmin } from "@/lib/authz";
import { cardDesignSchema } from "./lib/template";

export async function getAdminTemplate(id: string) {
  const actor = await requireAdmin();
  if (!actor.ok) return null;
  const { db } = await import("@/db");
  const [row] = await db
    .select({
      id: cardTemplates.id,
      name: cardTemplates.name,
      kind: cardTemplates.kind,
      status: cardTemplates.status,
      organizerId: cardTemplates.organizerId,
      organizerName: organizers.name,
      config: cardTemplates.config,
    })
    .from(cardTemplates)
    .leftJoin(organizers, eq(cardTemplates.organizerId, organizers.id))
    .where(eq(cardTemplates.id, id))
    .limit(1);
  if (!row) return null;
  const design = cardDesignSchema.safeParse(row.config).data;
  return { ...row, config: design?.kind === row.kind ? design : null };
}

export async function listTemplateOrganizers() {
  const actor = await requireAdmin();
  if (!actor.ok) return [];
  const { db } = await import("@/db");
  return db
    .select({ value: organizers.id, label: organizers.name })
    .from(organizers)
    .where(
      and(
        eq(organizers.status, "approved"),
        exists(
          db
            .select({ id: events.id })
            .from(events)
            .where(and(eq(events.organizerId, organizers.id), eq(events.customCardEnabled, true))),
        ),
      ),
    )
    .orderBy(asc(organizers.name), asc(organizers.id))
    .limit(100);
}
