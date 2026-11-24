import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { schema } from "../../src/db/schema";

export function connectAuditDatabase(direct = false) {
  const setting = direct ? "DATABASE_URL_UNPOOLED" : "DATABASE_URL";
  const url = new URL(process.env[setting] ?? "");
  if (
    process.env.APP_ENV !== "preview" ||
    process.env.E2E_TEST_MODE !== "1" ||
    url.pathname !== "/launch_audit" ||
    !url.hostname.endsWith(".neon.tech") ||
    url.hostname.includes("-pooler") === direct ||
    !["postgres:", "postgresql:"].includes(url.protocol)
  ) {
    throw new Error("Use the isolated launch_audit Neon preview database and test mailbox.");
  }
  const pool = new Pool({
    connectionString: url.toString(),
    max: direct ? 1 : 5,
    application_name: "events-launch-audit",
    connectionTimeoutMillis: 10_000,
    statement_timeout: direct ? 180_000 : 10_000,
  });
  return { db: drizzle({ client: pool, schema }), pool };
}
