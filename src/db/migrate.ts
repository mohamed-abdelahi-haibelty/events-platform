import "./load-env";

import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

import { getMigrationUrl } from "./migration-url";
import { withMigrationLock } from "./migration-lock";

async function main() {
  const pool = new Pool({
    connectionString: getMigrationUrl(),
    max: 1,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 60_000,
  });
  try {
    await withMigrationLock(pool, (db) => migrate(db, { migrationsFolder: "./src/db/migrations" }));
    console.info("Database migrations applied.");
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  // Driver exceptions can include connection information and SQL parameters.
  console.error("Database migration failed. Check the direct URL, connectivity and migration SQL.");
  process.exitCode = 1;
});
