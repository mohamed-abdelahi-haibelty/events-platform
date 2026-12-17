/**
 * Staging showcase: realistic French and Arabic events, organizers, registrations and
 * check-ins, with real public-domain photos. Runs against the staging database only.
 *
 *   SHOWCASE_EMAILS="admin@x,organizer@x,agent@x,participant@x;admin@y,…" pnpm db:seed-showcase
 *
 * Each group of four addresses is one tester's own accounts (for example Gmail "+"
 * aliases); groups are separated by ";" (up to four). They are given on the command line
 * and never committed. Safe to re-run: existing rows stay.
 */
import "../src/db/load-env";

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";

import { getMigrationUrl } from "../src/db/migration-url";
import { schema } from "../src/db/schema";
import { credentialsFromEnv } from "./cloudinary-credentials";
import { seedShowcase, uploadShowcaseMedia } from "./showcase/seed";

async function main() {
  if (process.env.APP_ENV !== "preview") throw new Error("Set APP_ENV=preview (staging only).");
  const groups = z
    .array(z.array(z.email()).length(4))
    .min(1)
    .max(4)
    .parse(
      (process.env.SHOWCASE_EMAILS ?? "")
        .split(";")
        .filter((group) => group.trim())
        .map((group) => group.split(",").map((v) => v.trim())),
    )
    .map(([admin = "", organizer = "", agent = "", participant = ""]) => ({
      admin,
      organizer,
      agent,
      participant,
    }));
  const media = await uploadShowcaseMedia(credentialsFromEnv());
  console.info(`Media: ${media.uploaded} uploaded, ${media.total - media.uploaded} already there.`);
  const pool = new Pool({
    connectionString: getMigrationUrl(),
    max: 8,
    connectionTimeoutMillis: 10_000,
  });
  try {
    const result = await seedShowcase(drizzle({ client: pool, schema }), groups);
    console.info(
      `Showcase seeded: ${result.events} events, ${result.registered} registrations, ${result.checkedIn} check-ins.`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
  const message = error instanceof Error ? error.message.split("\n")[0] : "unknown error";
  console.error("Showcase seed failed:", message, cause);
  process.exitCode = 1;
});
