import "server-only";

import { appendFileSync } from "node:fs";

import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { DATABASE_POOL } from "@/lib/config";
import { serverEnv } from "@/lib/env";

import { schema } from "./schema";

function createDatabase() {
  if (!serverEnv.DATABASE_URL) throw new Error("DATABASE_URL is required for database access.");
  const pool = new Pool({ connectionString: serverEnv.DATABASE_URL, ...DATABASE_POOL });
  attachDatabasePool(pool);
  // Idle socket errors may contain credentials or provider details. Log only the category.
  pool.on("error", () => console.error("Database pool idle connection error."));
  const countFile = serverEnv.APP_ENV === "test" ? process.env.TEST_DB_QUERY_COUNT_FILE : undefined;
  return drizzle({
    client: pool,
    schema,
    // The production-build integration test records one byte per statement.
    // The SQL, parameters and connection configuration stay out of the artifact.
    ...(countFile ? { logger: { logQuery: () => appendFileSync(countFile, ".") } } : {}),
  });
}

// Retain one pool across development hot reloads; production modules are instance singletons.
const globalDatabase = globalThis as typeof globalThis & {
  database?: ReturnType<typeof createDatabase>;
};
export const db = globalDatabase.database ?? createDatabase();
if (serverEnv.APP_ENV === "development") globalDatabase.database = db;

export type Database = typeof db;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Resolves only after commit; any callback failure rolls back the entire transaction. */
export function withTransaction<T>(callback: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(callback);
}
