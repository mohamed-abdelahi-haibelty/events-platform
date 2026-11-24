/**
 * After a merge to main: wait until Vercel serves that commit in production, then run
 * the deployment smoke tests against it. A failed smoke test rolls production back to
 * the previous deployment through the Vercel CLI login of this machine.
 *
 *   pnpm smoke:production            checks the current origin/main commit
 *   pnpm smoke:production <sha>      checks a specific commit
 */
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { z } from "zod";

/**
 * While the pre-launch gate is closed, the smoke tests need its key to see the real site.
 * The owner keeps it in the ignored `.env.local` under a separate name, so local
 * development is never gated.
 */
function productionLaunchKey() {
  if (process.env.PRODUCTION_LAUNCH_ACCESS_KEY) return process.env.PRODUCTION_LAUNCH_ACCESS_KEY;
  try {
    return parseEnv(readFileSync(".env.local", "utf8")).PRODUCTION_LAUNCH_ACCESS_KEY ?? "";
  } catch {
    return "";
  }
}

const productionUrl = z
  .url({ protocol: /^https$/ })
  .parse(process.env.PRODUCTION_URL ?? "https://events.mr");
const waitMinutes = 15;

function targetCommit() {
  const fromArgs = process.argv[2];
  if (fromArgs)
    return z
      .string()
      .regex(/^[a-f0-9]{40}$/)
      .parse(fromArgs);
  execFileSync("git", ["fetch", "--quiet", "origin", "main"]);
  return execFileSync("git", ["rev-parse", "origin/main"], { encoding: "utf8" }).trim();
}

async function servedCommit() {
  try {
    const response = await fetch(new URL("/api/health", productionUrl), {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const body = z.object({ commit: z.string().nullish() }).safeParse(await response.json());
    return body.success ? body.data.commit : undefined;
  } catch {
    return undefined;
  }
}

async function main() {
  const commit = targetCommit();
  console.log(`Waiting for production to serve ${commit.slice(0, 7)} at ${productionUrl}`);
  const deadline = Date.now() + waitMinutes * 60_000;
  while ((await servedCommit()) !== commit) {
    if (Date.now() > deadline) {
      console.error(
        `Production did not serve ${commit.slice(0, 7)} within ${waitMinutes} minutes. ` +
          "Check the build in the Vercel dashboard; the previous deployment keeps serving.",
      );
      process.exit(1);
    }
    await new Promise((resolve) => setTimeout(resolve, 15_000));
  }
  console.log("Deployed. Running the production smoke tests.");
  const smoke = spawnSync(
    "pnpm",
    ["exec", "playwright", "test", "--config", "playwright.deployment.config.ts"],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        BASE_URL: productionUrl,
        DEPLOYMENT_ENV: "production",
        EXPECTED_COMMIT: commit,
        LAUNCH_ACCESS_KEY: productionLaunchKey(),
      },
    },
  );
  if (smoke.status === 0) {
    console.log("Production smoke tests passed.");
    return;
  }
  console.error("Production smoke tests failed. Rolling back to the previous deployment.");
  const rollback = spawnSync(
    "pnpm",
    ["dlx", "vercel@59.16.0", "rollback", "--yes", "--timeout", "3m"],
    { stdio: "inherit" },
  );
  console.error(
    rollback.status === 0
      ? "Rolled back. Fix forward through a new pull request."
      : "Rollback failed: roll back from the Vercel dashboard (Deployments → Instant Rollback).",
  );
  process.exit(1);
}

void main();
