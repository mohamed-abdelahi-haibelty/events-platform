import "./load-env";

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { getMigrationUrl } from "./migration-url";
import * as schema from "./schema/app-meta";
import { seed } from "./seed-data";

async function main() {
  const pool = new Pool({
    connectionString: getMigrationUrl(),
    max: 1,
    connectionTimeoutMillis: 10_000,
  });
  try {
    await seed(drizzle({ client: pool, schema }));
    console.info("Database seed completed.");
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  console.error("Database seed failed. Check the direct URL and apply migrations first.");
  process.exitCode = 1;
});
