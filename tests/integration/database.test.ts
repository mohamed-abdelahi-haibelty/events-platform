import { Client } from "pg";
import { expect, test } from "vitest";
import { z } from "zod";

test("connects to the disposable Postgres database", async () => {
  const result = z.url({ protocol: /^postgres(ql)?$/ }).safeParse(process.env.TEST_DATABASE_URL);
  if (!result.success) {
    throw new Error("Set TEST_DATABASE_URL to a disposable Postgres database before testing.");
  }

  const client = new Client({ connectionString: result.data, connectionTimeoutMillis: 5_000 });
  try {
    await client.connect();
    // Harness-only connectivity probe; application SQL will use Drizzle.
    const response = await client.query<{ value: number }>("SELECT 1 AS value");
    expect(response.rows).toEqual([{ value: 1 }]);
  } finally {
    await client.end();
  }
});
