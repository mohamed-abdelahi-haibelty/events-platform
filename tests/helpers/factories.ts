import { v7 } from "uuid";
import type { Database, Transaction } from "@/db";
import { user } from "@/db/schema/auth";
import { organizers } from "@/db/schema/organizers";
import { events, eventDays, eventTranslations } from "@/db/schema/events";
import { deriveEventDays } from "@/features/events/lib/days";

type Connection = Database | Transaction;
/** Synthetic records only. Each factory returns the inserted row for composable ownership fixtures. */
export async function createUser(
  db: Connection,
  overrides: Partial<typeof user.$inferInsert> = {},
) {
  const id = overrides.id ?? v7();
  const [row] = await db
    .insert(user)
    .values({ id, name: "Fixture", email: `${id}@example.test`, ...overrides })
    .returning();
  if (!row) throw new Error("User fixture was not inserted");
  return row;
}
export async function createOrganizer(
  db: Connection,
  overrides: Partial<typeof organizers.$inferInsert> = {},
) {
  const ownerUserId = overrides.ownerUserId ?? (await createUser(db)).id;
  const [row] = await db
    .insert(organizers)
    .values({
      ownerUserId,
      name: "Organisation exemple",
      slug: `organizer-${v7()}`,
      status: "approved",
      ...overrides,
    })
    .returning();
  if (!row) throw new Error("Organizer fixture was not inserted");
  return row;
}
export async function createEvent(
  db: Connection,
  overrides: Partial<typeof events.$inferInsert> = {},
  children: {
    translations?: Omit<typeof eventTranslations.$inferInsert, "eventId">[];
    days?: Omit<typeof eventDays.$inferInsert, "eventId">[];
  } = {},
) {
  return db.transaction(async (tx) => {
    const createdBy = overrides.createdBy ?? (await createUser(tx)).id;
    const [row] = await tx
      .insert(events)
      .values({
        createdBy,
        slug: `event-${v7()}`,
        sourceLabel: "Synthetic fixture",
        startsAt: new Date("2026-11-20T10:00Z"),
        endsAt: new Date("2026-11-20T18:00Z"),
        ...overrides,
      })
      .returning();
    if (!row) throw new Error("Event fixture was not inserted");
    await tx.insert(eventTranslations).values(
      (children.translations ?? [{ locale: "fr", title: "Événement exemple" }]).map((t) => ({
        ...t,
        eventId: row.id,
      })),
    );
    await tx.insert(eventDays).values(
      (children.days ?? deriveEventDays(row.startsAt, row.endsAt, row.timezone)).map((d) => ({
        ...d,
        eventId: row.id,
      })),
    );
    return row;
  });
}
