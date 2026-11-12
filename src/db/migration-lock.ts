import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";

/** Keep schema cloning and production migrations on the same schema revision. */
export async function withMigrationLock<T>(
  pool: Pool,
  operation: (db: NodePgDatabase) => Promise<T>,
) {
  const client = await pool.connect();
  const db = drizzle(client);
  try {
    await db.execute(sql`select pg_advisory_lock(hashtext('events-platform:migrations'))`);
    return await operation(db);
  } finally {
    // Destroying this client also releases the session lock, including on failure.
    client.release(true);
  }
}
