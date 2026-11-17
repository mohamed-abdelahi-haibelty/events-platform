import "server-only";

import { and, eq } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";

import { registrations } from "@/db/schema/registrations";
import { listQuestions } from "@/features/events/questions";
import { getSession } from "@/lib/authz";
import { eventTag } from "@/lib/cache/tags";

import type { EventQuestion } from "./lib/questions";

/**
 * An event's questions for the registration screen: public data, cached with the
 * event (saving questions expires `event:<id>`), so opening the form costs no query.
 */
export async function getRegistrationQuestions(eventId: string): Promise<EventQuestion[]> {
  "use cache";
  cacheTag(eventTag(eventId));
  cacheLife("max");
  const { db } = await import("@/db");
  return listQuestions(db, eventId);
}

/**
 * The signed-in person's confirmed registration for an event, or null (also when no
 * one is signed in: an anonymous request makes no query). Private, never cached.
 */
export async function getOwnRegistration(eventId: string) {
  const actor = await getSession();
  if (!actor.ok) return null;
  const { db } = await import("@/db");
  const [row] = await db
    .select({
      id: registrations.id,
      createdAt: registrations.createdAt,
      cardToken: registrations.cardToken,
    })
    .from(registrations)
    .where(
      and(
        eq(registrations.eventId, eventId),
        eq(registrations.userId, actor.value.userId),
        eq(registrations.status, "confirmed"),
      ),
    )
    .limit(1);
  return row ?? null;
}
