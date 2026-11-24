/**
 * Local quality gate. Runs every check the project requires, in parallel where the
 * checks are independent, and prints only the output of the steps that fail. Full
 * logs are kept in `.verify/` for inspection.
 *
 *   pnpm check              static checks, unit and integration tests, audit
 *   pnpm verify             the above, then the production build, the browser tests
 *                           and the monitoring privacy suite
 *   pnpm verify --lighthouse   also the Lighthouse budgets against the local build
 *   pnpm verify --low-resource   runs static checks serially and uses one test worker
 *
 * A failed step stops the later phases; rerun only the failing command while fixing,
 * then run the gate again once before merging.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { chromium } from "@playwright/test";

type Step = { name: string; command: string; env?: Record<string, string> };
type Result = { name: string; ok: boolean; seconds: number; log: string };

const args = new Set(process.argv.slice(2));
const quick = args.has("--quick");
const lighthouse = args.has("--lighthouse");
const lowResource = args.has("--low-resource");
const logDir = ".verify";

const staticSteps: Step[] = [
  { name: "typecheck", command: "pnpm typecheck" },
  { name: "lint", command: "pnpm lint" },
  { name: "i18n", command: "pnpm i18n:check" },
  { name: "unit", command: "pnpm test" },
  { name: "integration", command: "pnpm test:integration" },
  { name: "audit", command: "pnpm audit --audit-level high" },
];

// Same build the browser tests and Lighthouse run against: test configuration and no
// database at build time, as the browser server supplies a fresh test database.
const buildStep: Step = {
  name: "build",
  command: "pnpm build",
  env: { APP_ENV: "test", DATABASE_URL: "", DATABASE_URL_UNPOOLED: "" },
};
const browserStep: Step = { name: "browser", command: "pnpm test:e2e --reporter=dot" };
const prerenderStep: Step = {
  name: "prerender",
  command:
    "pnpm exec tsx scripts/verify-public-build.ts && pnpm exec tsx scripts/verify-route-bundles.ts",
};
const localBaseUrl = "http://localhost:3000";
// Builds its own preview-configured app, so it runs last, after anything that serves
// the test build.
const monitoringStep: Step = {
  name: "monitoring",
  command: `pnpm test:prepare-db && pnpm test:observability --reporter=dot${lowResource ? " --workers=1" : ""}`,
};
// Lighthouse needs a Chrome; a machine without one uses Playwright's Chromium.
const lighthouseStep: Step = {
  name: "lighthouse",
  command: "pnpm test:lighthouse",
  env: {
    BASE_URL: localBaseUrl,
    CHROME_PATH: process.env.CHROME_PATH ?? chromium.executablePath(),
  },
};

/** Performance checks measure the same build with the synthetic browser fixtures. */
async function withLocalServer<T>(task: (countFile: string) => Promise<T>) {
  const directory = await mkdtemp(join(tmpdir(), "events-performance-"));
  const countFile = join(directory, "query-count");
  await writeFile(countFile, "");
  const server = spawn("pnpm", ["exec", "tsx", "scripts/start-e2e.ts"], {
    env: {
      ...process.env,
      E2E_AUTH_SECRET: randomBytes(48).toString("base64url"),
      TEST_DB_QUERY_COUNT_FILE: countFile,
    },
    stdio: "ignore",
    detached: true,
  });
  try {
    const deadline = Date.now() + 60_000;
    for (;;) {
      const up = await fetch(`${localBaseUrl}/api/health`).then(
        (response) => response.ok,
        () => false,
      );
      if (up) break;
      if (Date.now() > deadline) throw new Error("Local server did not start for Lighthouse.");
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    return await task(countFile);
  } finally {
    if (server.pid) process.kill(-server.pid, "SIGTERM");
    await rm(directory, { recursive: true, force: true });
  }
}

function run(step: Step): Promise<Result> {
  const started = performance.now();
  return new Promise((resolve) => {
    const child = spawn(step.command, {
      shell: true,
      env: {
        ...process.env,
        FORCE_COLOR: "0",
        ...(lowResource ? { E2E_WORKERS: "1", VITEST_MAX_WORKERS: "1" } : {}),
        ...step.env,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let log = "";
    child.stdout.on("data", (chunk: Buffer) => (log += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (log += chunk.toString()));
    child.on("close", async (code) => {
      const seconds = Math.round((performance.now() - started) / 1000);
      await writeFile(`${logDir}/${step.name}.log`, log);
      const ok = code === 0;
      console.log(`${ok ? "ok  " : "FAIL"} ${step.name.padEnd(12)} ${seconds}s`);
      resolve({ name: step.name, ok, seconds, log });
    });
  });
}

async function phase(steps: Step[]) {
  const results = await Promise.all(steps.map(run));
  const failed = results.filter((result) => !result.ok);
  for (const result of failed) {
    const lines = result.log.trimEnd().split("\n");
    console.log(`\n--- ${result.name}: last ${Math.min(lines.length, 60)} lines ---`);
    console.log(lines.slice(-60).join("\n"));
    console.log(`--- full log: ${logDir}/${result.name}.log ---`);
  }
  return failed.length === 0;
}

async function main() {
  const started = performance.now();
  await mkdir(logDir, { recursive: true });
  const phases = lowResource ? staticSteps.map((step) => [step]) : [staticSteps];
  if (!quick) phases.push([buildStep], [prerenderStep], [browserStep]);
  let ok = true;
  for (const steps of phases) {
    ok = await phase(steps);
    if (!ok) break;
  }
  if (ok && !quick) {
    ok = await withLocalServer(async (countFile) => {
      const runtimeChecks: Step[] = [
        {
          name: "warm-cache",
          command: "pnpm exec tsx scripts/verify-warm-cache.ts",
          env: { BASE_URL: localBaseUrl, TEST_DB_QUERY_COUNT_FILE: countFile },
        },
        lighthouse
          ? lighthouseStep
          : {
              name: "public-bundles",
              command: "pnpm exec tsx scripts/verify-public-bundles.ts",
              env: { BASE_URL: localBaseUrl },
            },
      ];
      for (const step of runtimeChecks) {
        if (!(await phase([step]))) return false;
      }
      return true;
    });
  }
  if (ok && !quick) ok = await phase([monitoringStep]);
  const total = Math.round((performance.now() - started) / 1000);
  const summary = `${ok ? "PASSED" : "FAILED"} in ${total}s (${quick ? "check" : "verify"}${lighthouse ? " + lighthouse" : ""}${lowResource ? ", low resource" : ""})`;
  console.log(`\n${summary}`);
  await writeFile(`${logDir}/summary.txt`, `${summary}\n`);
  if (!ok) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error("Verification could not run:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
