import { sql } from "drizzle-orm";

import type { Database } from "@/db";

/** The migration-owned retention routine deletes one bounded batch of expired rows. */
export async function purgeExpiredAuditEntries(db: Database): Promise<{ deleted: number }> {
  const result = await db.execute<{ deleted: number }>(
    sql`select public.purge_expired_audit_entries() as deleted`,
  );
  return { deleted: result.rows[0]?.deleted ?? 0 };
}
