import "server-only";

import { and, desc, eq, ilike, isNull, lt, not, or, sql } from "drizzle-orm";
import { z } from "zod";
import { user } from "@/db/schema/auth";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { requireAdmin } from "@/lib/authz";
import { ADMIN } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import type { accountListSchema } from "./account-schemas";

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

export async function listAccounts({ q, role, status, cursor }: z.infer<typeof accountListSchema>) {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  const pattern = q ? `%${q.replace(/[\\%_]/g, (character) => `\\${character}`)}%` : null;
  const rows = await db
    .select(account)
    .from(user)
    .where(
      and(
        cursor ? lt(user.id, cursor) : undefined,
        role === "admin"
          ? eq(user.role, "admin")
          : role === "user"
            ? sql`${user.role} is distinct from 'admin'`
            : undefined,
        status === "suspended" ? suspended : status === "active" ? not(suspended) : undefined,
        pattern
          ? or(
              ilike(name, pattern),
              ilike(user.name, pattern),
              ilike(user.email, pattern),
              ilike(user.phone, pattern),
            )
          : undefined,
      ),
    )
    .orderBy(desc(user.id))
    .limit(ADMIN.pageSize + 1);
  const items = rows.slice(0, ADMIN.pageSize);
  return { items, next: rows.length > ADMIN.pageSize ? (items.at(-1)?.id ?? null) : null };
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
