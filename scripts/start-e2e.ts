import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { schema } from "../src/db/schema";
import { seed } from "../src/db/seed-data";
import { ensureTestMailbox } from "../src/db/test-support/test-mailbox";
import { seedCalendarFixtures } from "../tests/helpers/calendar-fixtures";
import { getTestDatabaseUrl } from "../tests/helpers/db";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
async function main() {
  const url = getTestDatabaseUrl();
  const pool = new Pool({ connectionString: url });
  try {
    const db = drizzle({ client: pool, schema });
    await migrate(db, { migrationsFolder: "./src/db/migrations" });
    await ensureTestMailbox(db);
    // This URL was validated as a disposable loopback _test database. Browser runs
    // start with fresh fixtures; integration runs create separate databases.
    await db.execute(
      sql`truncate table "user", session, account, verification, rate_limit, rate_limits, email_daily_usage, test_mailbox cascade`,
    );
    // Reference data the pages read, as every deployment seeds it.
    await seed(db);
    // Calendar events exist before the server caches its first list.
    await seedCalendarFixtures(db);
  } finally {
    await pool.end();
  }
  const child = spawn("pnpm", ["start", "--hostname", "localhost"], {
    stdio: "inherit",
    env: {
      ...process.env,
      APP_ENV: "test",
      E2E_TEST_MODE: "1",
      DATABASE_URL: url,
      BETTER_AUTH_SECRET: process.env.E2E_AUTH_SECRET ?? "",
      BETTER_AUTH_URL: "http://localhost:3000",
    },
  });
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => child.kill(signal));
  child.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
}
main().catch(() => {
  console.error("Local browser test server failed to start.");
  process.exitCode = 1;
});
