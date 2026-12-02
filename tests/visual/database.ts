import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

import { schema } from "../../src/db/schema";
import { appMeta } from "../../src/db/schema/app-meta";
import { ensureTestMailbox } from "../../src/db/test-support/test-mailbox";
import { seedCardTemplates } from "../../src/features/cards/seed";
import { getTestDatabaseUrl } from "../helpers/db";

/**
 * The comparison tool's own disposable database, next to the browser-test one on the
 * same loopback server: `<name>_visual_test`. It is dropped and rebuilt on every run,
 * so the mockup sample content never reaches the browser-test, staging or production
 * databases.
 */
export function visualDatabaseUrl() {
  const url = new URL(getTestDatabaseUrl());
  url.pathname = url.pathname.replace(/_test$/, "_visual_test");
  return url.toString();
}

function databaseName(url: string) {
  const name = new URL(url).pathname.slice(1);
  if (!/^[a-z0-9_]+_visual_test$/.test(name)) throw new Error("Invalid visual database name.");
  return name;
}

/** Drops and recreates the visual database, migrated, with the standard card template. */
export async function recreateVisualDatabase() {
  const url = visualDatabaseUrl();
  const name = databaseName(url);
  const server = new Pool({ connectionString: getTestDatabaseUrl(), max: 1 });
  try {
    // The name is validated above; identifiers cannot be bound as parameters.
    await server.query(`drop database if exists "${name}" with (force)`);
    await server.query(`create database "${name}"`);
  } finally {
    await server.end();
  }
  const pool = new Pool({ connectionString: url, max: 4 });
  const db = drizzle({ client: pool, schema });
  await migrate(db, { migrationsFolder: "./src/db/migrations" });
  await ensureTestMailbox(db);
  await db.insert(appMeta).values({ key: "foundation", value: "ready" });
  await seedCardTemplates(db);
  return { url, db, close: () => pool.end() };
}

export type VisualDatabase = Awaited<ReturnType<typeof recreateVisualDatabase>>["db"];
