/** Prints this month's Cloudinary credit use against the free plan. `pnpm cloudinary:usage` */
import { getUsage } from "../src/lib/cloudinary/admin";
import { credentialsFromEnv } from "./cloudinary-credentials";

async function main() {
  const usage = await getUsage(credentialsFromEnv());
  const credits = (value: number | undefined) => (value ?? 0).toFixed(2);
  console.info(`Plan: ${usage.plan}`);
  console.info(
    `Credits: ${credits(usage.credits.usage)} of ${usage.credits.limit} (${usage.credits.used_percent.toFixed(1)}%)`,
  );
  console.info(
    `  Transformations: ${usage.transformations.usage ?? 0} → ${credits(usage.transformations.credits_usage)} credits`,
  );
  console.info(
    `  Storage: ${((usage.storage.usage ?? 0) / 1e6).toFixed(1)} MB → ${credits(usage.storage.credits_usage)} credits`,
  );
  console.info(
    `  Bandwidth: ${((usage.bandwidth.usage ?? 0) / 1e6).toFixed(1)} MB → ${credits(usage.bandwidth.credits_usage)} credits`,
  );
  console.info(`Assets: ${usage.resources} (derived: ${usage.derived_resources ?? 0})`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Cloudinary usage check failed.");
  process.exitCode = 1;
});
