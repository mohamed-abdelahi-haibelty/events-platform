import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";
import { getTestDatabaseUrl } from "../../helpers/db";
import { testMailbox } from "../../../src/db/test-support/test-mailbox";

/** Direct test-runner access only. No browser/server endpoint ever exposes codes. */
export async function readSignInCode(email: string) {
  if (
    (process.env.BASE_URL && !["1", "true"].includes(process.env.E2E_TEST_MODE ?? "")) ||
    process.env.APP_ENV === "production"
  ) {
    throw new Error("The mailbox helper requires non-production E2E_TEST_MODE=1");
  }
  if (process.env.BASE_URL && !process.env.DATABASE_URL)
    throw new Error("Set the isolated test deployment DATABASE_URL");
  const pool = new Pool({
    connectionString: process.env.BASE_URL ? process.env.DATABASE_URL : getTestDatabaseUrl(),
    max: 1,
  });
  try {
    const [message] = await drizzle(pool)
      .select({ payload: testMailbox.payload })
      .from(testMailbox)
      .where(and(eq(testMailbox.toAddress, email), eq(testMailbox.template, "verification-code")))
      .orderBy(desc(testMailbox.createdAt))
      .limit(1);
    return z.object({ code: z.string().regex(/^\d{6}$/) }).parse(message?.payload).code;
  } finally {
    await pool.end();
  }
}
