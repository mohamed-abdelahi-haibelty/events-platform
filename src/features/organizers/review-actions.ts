"use server";

import { eq } from "drizzle-orm";
import { updateTag } from "next/cache";

import { user } from "@/db/schema/auth";
import { organizers } from "@/db/schema/organizers";
import { writeAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/authz";
import { organizerSlugTag, organizerTag, organizersListTag } from "@/lib/cache/tags";
import { fail, ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";

import { canDecide, planOrganizerDecision } from "./lib/decision";
import { organizerDecisionSchema } from "./schemas";

/**
 * An administrator approves, refuses, suspends or reinstates an organizer. The status,
 * the audit row (with the reason) and the applicant's email commit together.
 */
export const decideOrganizerAction = createSafeAction({
  name: "organizers.decide",
  schema: organizerDecisionSchema,
  guard: requireAdmin,
  async handler(input, { userId, locale }) {
    if (!userId) return fail("UNAUTHENTICATED");
    // Lazy: the outbox opens the database pool on import (builds have no database).
    const [{ db }, { enqueue }, { kickOutbox }] = await Promise.all([
      import("@/db"),
      import("@/lib/email/outbox"),
      import("@/lib/email/kick"),
    ]);
    const plan = planOrganizerDecision(input.decision);
    const reason = input.decision === "approve" ? null : input.reason;

    const decided = await db.transaction(async (tx) => {
      const [current] = await tx
        .select({
          status: organizers.status,
          name: organizers.name,
          slug: organizers.slug,
          ownerId: user.id,
          ownerEmail: user.email,
          ownerLocale: user.locale,
        })
        .from(organizers)
        .innerJoin(user, eq(user.id, organizers.ownerUserId))
        .where(eq(organizers.id, input.organizerId))
        .limit(1)
        .for("update", { of: organizers });
      if (!current) return fail("NOT_FOUND");
      if (!canDecide(current.status, input.decision)) return fail("INVALID_TRANSITION");
      await tx
        .update(organizers)
        .set({
          status: plan.to,
          // The reason that explains the current state (a refusal or a suspension).
          decisionReason: plan.to === "approved" ? null : reason,
          reviewedBy: userId,
          reviewedAt: new Date(),
        })
        .where(eq(organizers.id, input.organizerId));
      await writeAudit(tx, {
        actorId: userId,
        actorRole: "admin",
        action: plan.audit,
        entityType: "organizer",
        entityId: input.organizerId,
        metadata: reason ? { reason } : {},
      });
      const options = {
        locale: current.ownerLocale ?? locale,
        priority: "notice" as const,
        dedupeKey: `${plan.audit}:${input.organizerId}:${Date.now()}`,
      };
      if (plan.email === "organizer-approved")
        await enqueue(
          tx,
          plan.email,
          current.ownerEmail,
          { organizationName: current.name },
          options,
        );
      if (plan.email === "organizer-rejected" && reason)
        await enqueue(
          tx,
          plan.email,
          current.ownerEmail,
          { organizationName: current.name, reason },
          options,
        );
      if (plan.email) {
        const { enqueueDecisionNotice } = await import("@/lib/push/decision-notices");
        await enqueueDecisionNotice(tx, {
          userId: current.ownerId,
          locale: options.locale,
          key: options.dedupeKey,
          kind: plan.email === "organizer-approved" ? "organizerApproved" : "organizerRejected",
          organizerId: input.organizerId,
        });
      }
      return ok(current.slug);
    });
    if (!decided.ok) return decided;
    if (plan.email) kickOutbox();
    // Public pages: the organizer's page and events appear or disappear with the status.
    updateTag(organizerTag(input.organizerId));
    updateTag(organizerSlugTag(decided.value));
    updateTag(organizersListTag());
    return ok({ organizerId: input.organizerId, status: plan.to });
  },
});
