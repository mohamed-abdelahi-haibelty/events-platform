/**
 * Staging showcase: realistic French and Arabic events, organizers, registrations and
 * check-ins, with poster covers drawn from public-domain photos. Runs against the staging database only.
 *
 *   SHOWCASE_EMAILS=admin@x,organizer@x,agent@x,participant@x pnpm db:seed-showcase
 *
 * The four addresses are the tester's own accounts (for example Gmail "+" aliases); they
 * are given on the command line and never committed. Safe to re-run: existing rows stay.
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
  const [admin, organizer, agent, participant] = z
    .array(z.email())
    .length(4)
    .parse((process.env.SHOWCASE_EMAILS ?? "").split(",").map((v) => v.trim()));
  const now = new Date();
  const media = await uploadShowcaseMedia(credentialsFromEnv(), now);
  console.info(`Media: ${media.uploaded} uploaded, ${media.total - media.uploaded} already there.`);
  const pool = new Pool({
    connectionString: getMigrationUrl(),
    max: 8,
    connectionTimeoutMillis: 10_000,
  });
  try {
    const result = await seedShowcase(
      drizzle({ client: pool, schema }),
      {
        admin: admin ?? "",
        organizer: organizer ?? "",
        agent: agent ?? "",
        participant: participant ?? "",
      },
      now,
    );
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
