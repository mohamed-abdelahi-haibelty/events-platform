import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import type { TestProject } from "vitest/node";

import { ensureTestMailbox } from "../src/db/test-support/test-mailbox";
import { createTestDatabase, getTestDatabaseUrl } from "./helpers/db";

declare module "vitest" {
  interface ProvidedContext {
    databaseName: string;
  }
}

export default async function setup(project: TestProject) {
  const name = `test_${randomUUID().replaceAll("-", "")}_test`;
  const pool = new Pool({
    connectionString: getTestDatabaseUrl(),
    max: 1,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
  });
  const control = drizzle(pool);
  const cleanup = async () => {
    try {
      // The name is generated here, never supplied by a caller or application env.
      await control.execute(sql`drop database if exists ${sql.identifier(name)}`);
    } finally {
      await pool.end();
    }
  };
  try {
    await control.execute(sql`create database ${sql.identifier(name)} template template0`);
    const database = createTestDatabase(name);
    try {
      // Once per run in a genuinely empty database, including public-qualified SQL.
      await migrate(database.db, { migrationsFolder: "./src/db/migrations" });
      await ensureTestMailbox(database.db);
    } finally {
      await database.close();
    }
    project.provide("databaseName", name);
  } catch {
    await cleanup();
    throw new Error(
      "Disposable database setup failed. Use a local test role with CREATEDB and review the migration SQL.",
    );
  }
  return cleanup;
}
