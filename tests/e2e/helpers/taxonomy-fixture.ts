import { test as base } from "./security-fixture";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Client } from "pg";

import { getTestDatabaseUrl } from "../../helpers/db";

/** Taxonomy cache tests share tags across browsers on the same test server. */
export const test = base.extend<{ taxonomyDb: NodePgDatabase }>({
  taxonomyDb: [
    async ({}, run) => {
      const connection = process.env.BASE_URL ? process.env.DATABASE_URL : getTestDatabaseUrl();
      if (!connection) throw new Error("Set the isolated test deployment DATABASE_URL");
      const client = new Client({ connectionString: connection });
      await client.connect();
      try {
        // Keep the session locked while the browser probes or invalidates the shared cache.
        await client.query("select pg_advisory_lock(hashtextextended($1, 0))", [
          "taxonomy-browser-tests",
        ]);
        await run(drizzle(client));
      } finally {
        await client.end();
      }
    },
    { timeout: 60_000 },
  ],
});
