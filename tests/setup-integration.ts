import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { TestProject } from "vitest/node";

import { createTestDatabase } from "./helpers/db";

declare module "vitest" {
  interface ProvidedContext {
    databaseSchema: string;
  }
}

export default async function setup(project: TestProject) {
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  const database = createTestDatabase(name);
  try {
    await database.db.execute(sql`create schema ${sql.identifier(name)}`);
    // Once per run, against a fresh schema; no application or Neon database is used.
    await migrate(database.db, { migrationsFolder: "./src/db/migrations", migrationsSchema: name });
    project.provide("databaseSchema", name);
  } catch {
    await database.db.execute(sql`drop schema if exists ${sql.identifier(name)} cascade`);
    await database.close();
    throw new Error("Disposable database migration failed; inspect the committed migration SQL.");
  }
  return async () => {
    try {
      await database.db.execute(sql`drop schema ${sql.identifier(name)} cascade`);
    } finally {
      await database.close();
    }
  };
}
