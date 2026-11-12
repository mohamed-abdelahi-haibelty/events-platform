import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";

import * as schema from "@/db/schema/app-meta";

export function getTestDatabaseUrl(): string {
  const parsed = z.url({ protocol: /^postgres(ql)?$/ }).safeParse(process.env.TEST_DATABASE_URL);
  if (!parsed.success)
    throw new Error("Set TEST_DATABASE_URL to a disposable local Postgres database.");
  const url = new URL(parsed.data);
  if (
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    !url.pathname.endsWith("_test") ||
    url.search !== ""
  ) {
    throw new Error(
      "TEST_DATABASE_URL must use a loopback host and a database name ending in _test, without query overrides.",
    );
  }
  return parsed.data;
}

function validateSchema(name: string) {
  if (!/^test_[a-f0-9]{32}$/.test(name)) throw new Error("Invalid disposable test schema.");
}

export function createTestDatabase(name: string) {
  validateSchema(name);
  const pool = new Pool({
    connectionString: getTestDatabaseUrl(),
    options: `-c search_path=${name},public`,
    max: 5,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
  });
  const db = drizzle({ client: pool, schema });
  return {
    db,
    async reset() {
      // Discover only tables in this run's schema; preserve the migration journal.
      const tables = await db.execute<{ tablename: string }>(sql`
        select tablename from pg_tables where schemaname = ${name}
        and tablename <> '__drizzle_migrations' order by tablename
      `);
      if (tables.rows.length) {
        const identifiers = tables.rows.map(
          ({ tablename }) => sql`${sql.identifier(name)}.${sql.identifier(tablename)}`,
        );
        await db.execute(sql`truncate table ${sql.join(identifiers, sql`, `)} cascade`);
      }
    },
    close: () => pool.end(),
  };
}
