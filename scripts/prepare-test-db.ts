import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { schema } from "../src/db/schema";
import { seed } from "../src/db/seed-data";
import { seedCardTemplates } from "../src/features/cards/seed";
import { ensureTestMailbox } from "../src/db/test-support/test-mailbox";
import { seedCalendarFixtures } from "../tests/helpers/calendar-fixtures";
import { seedEventPageFixtures } from "../tests/helpers/event-page-fixtures";
import { getTestDatabaseUrl } from "../tests/helpers/db";

/**
 * Migrates and resets the disposable loopback `_test` database for browser runs:
 * fresh accounts and limits, reference data as every deployment seeds it, and the
 * synthetic calendar and event pages (created before any server caches its first list).
 */
export async function prepareTestDatabase() {
  const url = getTestDatabaseUrl();
  const pool = new Pool({ connectionString: url });
  try {
    const db = drizzle({ client: pool, schema });
    await migrate(db, { migrationsFolder: "./src/db/migrations" });
    await ensureTestMailbox(db);
    await db.execute(
      sql`truncate table "user", session, account, verification, rate_limit, rate_limits, email_daily_usage, test_mailbox cascade`,
    );
    await seed(db);
    await seedCardTemplates(db);
    await seedCalendarFixtures(db);
    await seedEventPageFixtures(db);
  } finally {
    await pool.end();
  }
  return url;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  prepareTestDatabase().catch(() => {
    console.error("Test database preparation failed.");
    process.exitCode = 1;
  });
}
