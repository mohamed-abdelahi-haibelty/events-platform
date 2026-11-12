import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";

const historySchema = z.array(
  z.object({ hash: z.string().regex(/^[a-f0-9]{64}$/), created_at: z.string().regex(/^\d+$/) }),
);
type MigrationHistory = z.infer<typeof historySchema>;
type MigrationDatabase = Pick<NodePgDatabase, "execute">;

/** Only the migration journal is read; application rows never enter a preview. */
export async function readMigrationHistory(db: MigrationDatabase): Promise<MigrationHistory> {
  const exists = await db.execute(sql`select to_regclass('drizzle.__drizzle_migrations') as name`);
  if (!exists.rows[0]?.name) return [];
  const limit = readMigrationFiles({ migrationsFolder: "./src/db/migrations" }).length + 1;
  const result = await db.execute(sql`
    select hash, created_at::text from drizzle.__drizzle_migrations
    order by created_at limit ${limit}
  `);
  return historySchema.parse(result.rows);
}

/** Call once, inside a transaction, on a newly created schema-only preview. */
export async function restoreMigrationHistory(db: MigrationDatabase, history: MigrationHistory) {
  const committed = readMigrationFiles({ migrationsFolder: "./src/db/migrations" });
  if (
    history.some(
      (row, index) =>
        row.hash !== committed[index]?.hash ||
        Number(row.created_at) !== committed[index]?.folderMillis,
    )
  ) {
    throw new Error("Production migration history differs from the committed migrations");
  }
  if ((await readMigrationHistory(db)).length > 0) {
    throw new Error("Preview migration history must be empty");
  }
  for (const row of history) {
    await db.execute(sql`
      insert into drizzle.__drizzle_migrations (hash, created_at)
      values (${row.hash}, ${row.created_at})
    `);
  }
}
