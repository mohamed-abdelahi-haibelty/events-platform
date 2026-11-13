import "./load-env";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getMigrationUrl } from "./migration-url";
import { schema } from "./schema";
import { seedAdmin } from "./seed-admin-data";

async function main() {
  if (!process.env.INITIAL_ADMIN_EMAIL) throw new Error("INITIAL_ADMIN_EMAIL is required");
  if (process.env.APP_ENV === "production" && process.env.GITHUB_ACTIONS !== "true")
    throw new Error("Production changes must run in the merge pipeline");
  const pool = new Pool({ connectionString: getMigrationUrl(), max: 1 });
  try {
    await seedAdmin(drizzle({ client: pool, schema }), process.env.INITIAL_ADMIN_EMAIL);
    console.info("Administrator seed completed.");
  } finally {
    await pool.end();
  }
}
main().catch(() => {
  console.error("Administrator seed failed. Check configuration and account eligibility.");
  process.exitCode = 1;
});
