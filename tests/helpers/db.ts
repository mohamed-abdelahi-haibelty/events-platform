import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";

import { schema } from "@/db/schema";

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

function validateDatabase(name: string) {
  if (!/^test_[a-f0-9]{32}_test$/.test(name)) throw new Error("Invalid disposable test database.");
}

export function createTestDatabase(name: string) {
  validateDatabase(name);
  const url = new URL(getTestDatabaseUrl());
  url.pathname = `/${name}`;
  const pool = new Pool({
    connectionString: url.toString(),
    max: 5,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
  });
  const db = drizzle({ client: pool, schema });
  return {
    db,
    async reset() {
      // Only application tables in this run's database; the journal lives in drizzle.
      const tables = await db.execute<{ tablename: string }>(sql`
        select tablename from pg_tables where schemaname = 'public'
        and tablename <> '__drizzle_migrations' order by tablename
      `);
      if (tables.rows.length) {
        const identifiers = tables.rows.map(
          ({ tablename }) => sql`${sql.identifier("public")}.${sql.identifier(tablename)}`,
        );
        await db.transaction(async (tx) => {
          // This disposable database is owned by the fixture runner.
          await tx.execute(sql`alter table public.audit_log disable trigger audit_log_no_truncate`);
          await tx.execute(sql`truncate table ${sql.join(identifiers, sql`, `)} cascade`);
          await tx.execute(sql`alter table public.audit_log enable trigger audit_log_no_truncate`);
        });
      }
    },
    close: () => pool.end(),
  };
}
