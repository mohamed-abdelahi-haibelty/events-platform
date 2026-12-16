import "server-only";

import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  ilike,
  isNotNull,
  isNull,
  lt,
  not,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { user } from "@/db/schema/auth";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { requireAdmin } from "@/lib/authz";
import { ADMIN } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { keysetPage } from "@/lib/keyset-cursor";
import type { accountListSchema } from "./account-schemas";
import { phoneSearchDigits } from "./lib/account-search";

const suspended = sql<boolean>`(${user.banned} is true and (${user.banExpires} is null or ${user.banExpires} > (now() at time zone 'UTC')))`;
const name = sql<string>`coalesce(nullif(trim(concat_ws(' ', ${user.firstName}, ${user.lastName})), ''), nullif(trim(${user.name}), ''), ${user.email})`;
const account = {
  id: user.id,
  name,
  email: user.email,
  phone: user.phone,
  role: sql<"admin" | "user">`case when ${user.role} = 'admin' then 'admin' else 'user' end`,
  suspended,
};

/** The name a person gave, or null: the list says "no name" instead of repeating the email. */
const named = sql<
  string | null
>`coalesce(nullif(trim(concat_ws(' ', ${user.firstName}, ${user.lastName})), ''), nullif(trim(${user.name}), ''))`;

type AccountFilters = z.infer<typeof accountListSchema>;

function accountConditions({ q, role, status }: Omit<AccountFilters, "cursor" | "back" | "sort">) {
  const pattern = q ? `%${q.replace(/[\\%_]/g, (character) => `\\${character}`)}%` : null;
  const digits = q ? phoneSearchDigits(q) : null;
  return and(
    role === "admin"
      ? eq(user.role, "admin")
      : role === "user"
        ? sql`${user.role} is distinct from 'admin'`
        : role === "organizer"
          ? isNotNull(organizers.id)
          : undefined,
    status === "suspended" ? suspended : status === "active" ? not(suspended) : undefined,
    pattern
      ? or(
          ilike(name, pattern),
          ilike(user.name, pattern),
          ilike(user.email, pattern),
          ilike(user.phone, pattern),
          ilike(organizers.name, pattern),
          digits
            ? sql`regexp_replace(${user.phone}, '\\D', '', 'g') like ${`%${digits}%`}`
            : undefined,
        )
      : undefined,
  );
}

/**
 * One page of accounts, newest or oldest first, with the position of its first row in the
 * whole result. `back` reads the page before `cursor`.
 */
export async function listAccounts({ cursor, back, sort, ...filters }: AccountFilters) {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  // Ids are time-ordered. Reading up the list means ascending ids.
  const oldest = sort === "oldest";
  const backward = back === "1" && cursor !== undefined;
  const ascending = oldest !== backward;
  const where = accountConditions(filters);
  const [rows, [counted]] = await Promise.all([
    db
      .select({
        ...account,
        named,
        createdAt: user.createdAt,
        organizer: { name: organizers.name, status: organizers.status },
      })
      .from(user)
      .leftJoin(organizers, eq(organizers.ownerUserId, user.id))
      .where(
        and(cursor ? (ascending ? gt(user.id, cursor) : lt(user.id, cursor)) : undefined, where),
      )
      .orderBy(ascending ? asc(user.id) : desc(user.id))
      .limit(ADMIN.pageSize + 1),
    db
      .select({ total: count() })
      .from(user)
      .leftJoin(organizers, eq(organizers.ownerUserId, user.id))
      .where(where),
  ]);
  const page = keysetPage(rows, ADMIN.pageSize, { cursor, back: backward });
  const first = page.rows[0];
  const [ahead] =
    first && page.hasPrevious
      ? await db
          .select({ value: count() })
          .from(user)
          .leftJoin(organizers, eq(organizers.ownerUserId, user.id))
          .where(and(where, oldest ? lt(user.id, first.id) : gt(user.id, first.id)))
      : [];
  const items = page.rows.map(({ organizer, ...row }) => ({
    ...row,
    organizer: organizer?.name ? organizer : null,
    isViewer: row.id === actor.value.userId,
  }));
  return {
    items,
    total: counted?.total ?? 0,
    /** Position of the first row shown, from 1. */
    from: (ahead?.value ?? 0) + 1,
    previous: page.hasPrevious ? (first?.id ?? null) : null,
    next: page.hasNext ? (items.at(-1)?.id ?? null) : null,
  };
}

/** How many accounts each filter pill holds, over all accounts. */
export async function countAccounts() {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  const [row] = await db
    .select({
      all: count(),
      admin: count(sql`case when ${user.role} = 'admin' then 1 end`),
      user: count(sql`case when ${user.role} is distinct from 'admin' then 1 end`),
      organizer: count(organizers.id),
      active: count(sql`case when not ${suspended} then 1 end`),
      suspended: count(sql`case when ${suspended} then 1 end`),
    })
    .from(user)
    .leftJoin(organizers, eq(organizers.ownerUserId, user.id));
  return row ?? { all: 0, admin: 0, user: 0, organizer: 0, active: 0, suspended: 0 };
}

export type AccountListRow = Awaited<ReturnType<typeof listAccounts>>["items"][number];

export async function getAccountForAdmin(id: string) {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  if (!z.uuid().safeParse(id).success) return null;
  const { db } = await import("@/db");
  const [row] = await db
    .select({
      ...account,
      createdAt: user.createdAt,
      profileCompletedAt: user.profileCompletedAt,
      organizer: { id: organizers.id, name: organizers.name, status: organizers.status },
      registrationCount: db.$count(registrations, eq(registrations.userId, user.id)),
      eventCount: db.$count(
        events,
        or(
          eq(events.organizerId, organizers.id),
          and(isNull(events.organizerId), eq(events.createdBy, user.id)),
        ),
      ),
    })
    .from(user)
    .leftJoin(organizers, eq(organizers.ownerUserId, user.id))
    .where(eq(user.id, id))
    .limit(1);
  return row ? { ...row, isViewer: row.id === actor.value.userId } : null;
}
