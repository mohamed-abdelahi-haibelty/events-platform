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
 *   pnpm verify --resume    reuses checks (and browser spec files) that already passed
 *                           with exactly the current inputs; everything else runs
 *
 * Every run records the checks that passed, keyed by a hash of their inputs (see
 * scripts/gate/inputs.ts). Without --resume nothing is reused: the full gate runs. A
 * failed step stops the later phases. After fixing, `--resume` reruns what failed, what
 * never ran and what the fix invalidated; its PASSED means every check has a pass for
 * the complete current source state. Summary: `.verify/summary.txt`; one line per run
 * in `.verify/history.jsonl`.
 */
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv, stripVTControlCharacters } from "node:util";

import { chromium, webkit } from "@playwright/test";
import { Pool } from "pg";

import { browserInputs, specFiles, specOutcomes, type JsonReport } from "./gate/browser";
import {
  environmentFacts,
  inputKey,
  inside,
  isBrowserOnly,
  isBuildInput,
  isDoc,
  isGateInfrastructure,
  sameTree,
  snapshot,
  type Predicate,
} from "./gate/inputs";
import { acquireLock, isProcessAlive, releaseLock } from "./gate/lock";
import {
  countTests,
  findPass,
  formatSummary,
  loadStore,
  recordFailure,
  recordPass,
  saveStore,
  verdict,
  type Outcome,
  type RunRecord,
} from "./gate/results";

type Step = {
  name: string;
  command: string;
  env?: Record<string, string>;
  inputs: Predicate;
  /** Results that depend on the test database server or the installed browsers. */
  needs?: Array<"database" | "browsers">;
  facts?: string[];
};
type Result = { name: string; ok: boolean; seconds: number; log: string };

const OPTIONS = ["--quick", "--lighthouse", "--low-resource", "--resume"];
const argv = process.argv.slice(2);
const unknown = argv.filter((arg) => !OPTIONS.includes(arg));
if (unknown.length) {
  console.error(`Unknown option: ${unknown.join(" ")} (known: ${OPTIONS.join(" ")})`);
  process.exit(2);
}
const args = new Set(argv);
const quick = args.has("--quick");
const lighthouse = args.has("--lighthouse");
const lowResource = args.has("--low-resource");
const resume = args.has("--resume");
const logDir = ".verify";
const storePath = `${logDir}/results.json`;
const buildStamp = ".next/gate-build.json";
let level = `${quick ? "check" : "verify"}${lighthouse ? " + lighthouse" : ""}${lowResource ? ", low resource" : ""}${resume ? ", resume" : ""}`;
const workerEnv: Record<string, string> = lowResource
  ? { E2E_WORKERS: "1", VITEST_MAX_WORKERS: "1" }
  : {};

const notDocs: Predicate = (file) => !isDoc(file);
const vitestInputs: Predicate = (file) => !isDoc(file) && !isBrowserOnly(file);
const runtimeInputs: Predicate = (file) => isBuildInput(file) || inside(file, "tests/helpers");

const staticSteps: Step[] = [
  { name: "typecheck", command: "pnpm typecheck", inputs: notDocs },
  { name: "lint", command: "pnpm lint", inputs: () => true },
  { name: "i18n", command: "pnpm i18n:check", inputs: notDocs },
  { name: "unit", command: "pnpm test", inputs: vitestInputs },
  {
    name: "integration",
    command: "pnpm test:integration",
    inputs: vitestInputs,
    needs: ["database"],
  },
  {
    name: "audit",
    command: "pnpm audit --audit-level high",
    // Manifests and lockfile are in every key; the advisory database changes daily,
    // so a pass holds until midnight UTC.
    inputs: () => false,
    facts: [`date ${new Date().toISOString().slice(0, 10)}`],
  },
];

// Same build the browser tests and Lighthouse run against: test configuration and no
// database at build time, as the browser server supplies a fresh test database.
const buildStep: Step = {
  name: "build",
  command: "pnpm build",
  env: { APP_ENV: "test", DATABASE_URL: "", DATABASE_URL_UNPOOLED: "" },
  inputs: isBuildInput,
};
const prerenderStep: Step = {
  name: "prerender",
  command:
    "pnpm exec tsx scripts/verify-public-build.ts && pnpm exec tsx scripts/verify-route-bundles.ts",
  inputs: isBuildInput,
};
const browserCommand = "pnpm test:e2e --reporter=dot,json";
const localBaseUrl = "http://localhost:3000";
const warmCacheStep: Step = {
  name: "warm-cache",
  command: "pnpm exec tsx scripts/verify-warm-cache.ts",
  env: { BASE_URL: localBaseUrl },
  inputs: runtimeInputs,
  needs: ["database"],
};
const publicBundlesStep: Step = {
  name: "public-bundles",
  command: "pnpm exec tsx scripts/verify-public-bundles.ts",
  env: { BASE_URL: localBaseUrl },
  inputs: runtimeInputs,
  needs: ["database"],
};
// Lighthouse needs a Chrome; a machine without one uses Playwright's Chromium.
const lighthouseStep: Step = {
  name: "lighthouse",
  command: "pnpm test:lighthouse",
  env: {
    BASE_URL: localBaseUrl,
    CHROME_PATH: process.env.CHROME_PATH ?? chromium.executablePath(),
  },
  inputs: (file) => runtimeInputs(file) || file === "lighthouserc.cjs",
  needs: ["database", "browsers"],
};
// Builds its own preview-configured app (into .next-preview, see its Playwright
// configuration), so it runs last, after anything that serves the test build.
const monitoringStep: Step = {
  name: "monitoring",
  command: `pnpm test:prepare-db && pnpm test:observability --reporter=dot${lowResource ? " --workers=1" : ""}`,
  inputs: (file) =>
    isBuildInput(file) ||
    inside(file, "tests/observability", "tests/helpers") ||
    file === "playwright.observability.config.ts",
  needs: ["database", "browsers"],
};

const children = new Set<ChildProcess>();
let interrupted = false;
let treeChanged = false;
const started = performance.now();
const startedAt = new Date();
// The verified state: taken at the start, so an interrupt only has to write files.
const revision = `${git(["rev-parse", "--short", "HEAD"]) || "unknown"}${git(["status", "--porcelain"]) ? "+uncommitted" : ""}`;
const outcomes = new Map<string, Outcome>();
const store = loadStore(storePath);
/** Whether recorded passes may be used: --resume, and no infrastructure change since a fresh pass. */
let reuse = resume;

// Taken before the first check actually runs (a fully reused run needs no lock).
const machineLock = join(homedir(), ".cache", "dev-gate.lock");
let locked: Promise<void> | undefined;
function ensureLock() {
  locked ??= (async () => {
    mkdirSync(join(homedir(), ".cache"), { recursive: true });
    const info = {
      pid: process.pid,
      project: process.cwd(),
      command: `verify ${argv.join(" ")}`.trim(),
      startedAt: new Date().toISOString(),
    };
    await acquireLock(machineLock, info, {
      isAlive: isProcessAlive,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      onWait: (holder) =>
        console.log(
          typeof holder === "string"
            ? `Waiting for ${machineLock} (unreadable; delete it if no verification is running)`
            : `Waiting for another heavy verification: ${holder.project} (${holder.command}, pid ${holder.pid}, since ${holder.startedAt})`,
        ),
    });
  })();
  return locked;
}
process.on("exit", () => releaseLock(machineLock, process.pid));

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

function git(gitArgs: string[]) {
  try {
    return execFileSync("git", gitArgs, { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

/** Server version of the test database: integration and browser results depend on it. */
async function databaseFact() {
  const local = existsSync(".env.local") ? parseEnv(readFileSync(".env.local", "utf8")) : {};
  const url = process.env.TEST_DATABASE_URL ?? local.TEST_DATABASE_URL;
  if (!url) return "database none";
  const pool = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 3_000 });
  try {
    const result = await pool.query<{ version: string }>("select version() as version");
    return `database ${result.rows[0]?.version ?? "unknown"}`;
  } catch {
    return "database unreachable";
  } finally {
    await pool.end().catch(() => undefined);
  }
}

/** Performance checks measure the same build with the synthetic browser fixtures. */
async function withLocalServer<T>(task: (countFile: string) => Promise<T>) {
  await ensureLock();
  const directory = await mkdtemp(join(tmpdir(), "events-performance-"));
  const countFile = join(directory, "query-count");
  writeFileSync(countFile, "");
  const server = spawn("pnpm", ["exec", "tsx", "scripts/start-e2e.ts"], {
    env: {
      ...process.env,
      E2E_AUTH_SECRET: randomBytes(48).toString("base64url"),
      TEST_DB_QUERY_COUNT_FILE: countFile,
    },
    stdio: "ignore",
    detached: true,
  });
  children.add(server);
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
    children.delete(server);
    if (server.pid) process.kill(-server.pid, "SIGTERM");
    await rm(directory, { recursive: true, force: true });
  }
}

async function run(step: Step, extraEnv: Record<string, string> = {}, command = step.command) {
  await ensureLock();
  const startedStep = performance.now();
  return new Promise<Result>((resolve) => {
    // Own process group, so an interrupt stops the whole tree (pnpm → next → browsers).
    const child = spawn(command, {
      shell: true,
      detached: true,
      env: { ...process.env, FORCE_COLOR: "0", ...workerEnv, ...step.env, ...extraEnv },
      stdio: ["ignore", "pipe", "pipe"],
    });
    children.add(child);
    let log = "";
    child.stdout.on("data", (chunk: Buffer) => (log += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (log += chunk.toString()));
    child.on("close", (code, signal) => {
      children.delete(child);
      const seconds = Math.round((performance.now() - startedStep) / 1000);
      // Some tools colour their output regardless of FORCE_COLOR; logs and excerpts are plain.
      log = stripVTControlCharacters(log);
      if (code !== 0)
        log += `\n[gate] exited with ${signal ? `signal ${signal}` : `code ${code}`}\n`;
      writeFileSync(`${logDir}/${step.name}.log`, log);
      const ok = code === 0;
      // Kept until the next failure, so a later pass does not erase the evidence of a flake.
      if (!ok && !interrupted) writeFileSync(`${logDir}/${step.name}.failed.log`, log);
      if (!interrupted) console.log(`${ok ? "ok  " : "FAIL"} ${step.name.padEnd(14)} ${seconds}s`);
      resolve({ name: step.name, ok, seconds, log });
    });
  });
}

function printFailure(result: Result) {
  if (interrupted) return;
  const lines = result.log.trimEnd().split("\n");
  console.log(`\n--- ${result.name}: last ${Math.min(lines.length, 60)} lines ---`);
  console.log(lines.slice(-60).join("\n"));
  console.log(`--- full log: ${logDir}/${result.name}.log (kept as ${result.name}.failed.log) ---`);
}

async function main() {
  mkdirSync(logDir, { recursive: true });
  writeFileSync(
    `${logDir}/summary.txt`,
    `RUNNING (incomplete) since ${startedAt.toISOString()} (${level})\n`,
  );
  const planned = [
    ...staticSteps.map((step) => step.name),
    ...(quick
      ? []
      : [
          "build",
          "prerender",
          "browser",
          "warm-cache",
          lighthouse ? "lighthouse" : "public-bundles",
          "monitoring",
        ]),
  ];
  for (const name of planned) outcomes.set(name, { status: "not run", seconds: 0 });

  // The source state every result of this run is checked and stored against.
  const tree = snapshot();
  const baseFacts = environmentFacts(tree);
  const needFacts = {
    database: await databaseFact(),
    browsers: `browsers ${chromium.executablePath()} ${webkit.executablePath()}`,
  };
  const keyOf = (step: Step) =>
    inputKey(tree, step.inputs, [
      ...baseFacts,
      ...(step.needs ?? []).map((need) => needFacts[need]),
      ...(step.facts ?? []),
      step.command,
      JSON.stringify({ ...workerEnv, ...step.env }),
    ]);
  // A change to the gate or the test infrastructure is validated by one fresh full pass,
  // never by results recorded before it.
  const scope = quick ? "check" : "verify";
  const infrastructure = inputKey(tree, isGateInfrastructure, [process.version]);
  if (resume && store.verified[scope] !== infrastructure) {
    reuse = false;
    level += " → fresh: the gate or test infrastructure changed since the last fresh full pass";
    console.log(`Not reusing results: ${level.split("→ fresh: ")[1]}.`);
  }
  const reusable = (id: string, key: string) => (reuse ? findPass(store, id, key) : undefined);
  const reusedOutcome = (at: string, extra = ""): Outcome => ({
    status: "reused",
    seconds: 0,
    note: `reused: passed ${at.slice(0, 16).replace("T", " ")} UTC with identical inputs${extra}`,
  });

  /**
   * Stores a finished check's result, unless the run was interrupted or the sources
   * changed since the run started (the result would then belong to no single state).
   */
  const settle = (id: string, key: string, ok: boolean, unchanged = sameTree(tree)) => {
    if (interrupted) return undefined;
    // Once a change was seen, nothing later in the run is kept either.
    if (treeChanged || !unchanged) {
      treeChanged = true;
      return "not kept: sources changed during the run";
    }
    if (!ok) {
      recordFailure(store, id, key);
      return undefined;
    }
    return recordPass(store, id, key, new Date())
      ? "passed after a failure with identical inputs: possibly flaky, report it"
      : undefined;
  };
  const save = () => {
    if (!interrupted) saveStore(storePath, store);
  };

  /** Runs the steps without a valid pass: in parallel, or one by one in low-resource mode. */
  async function phase(steps: Step[]) {
    const pending: Array<{ step: Step; key: string }> = [];
    for (const step of steps) {
      const key = keyOf(step);
      const entry = reusable(step.name, key);
      if (entry) {
        outcomes.set(step.name, reusedOutcome(entry.at));
        console.log(`same ${step.name.padEnd(14)} reused`);
      } else pending.push({ step, key });
    }
    const results: Result[] = [];
    const execute = async ({ step, key }: { step: Step; key: string }) => {
      const result = await run(step);
      results.push(result);
      outcomes.set(step.name, {
        status: result.ok ? "pass" : "FAIL",
        seconds: result.seconds,
        tests: countTests(result.log),
        note: settle(step.name, key, result.ok),
      });
      save();
      return result.ok;
    };
    if (lowResource) {
      for (const item of pending) if (!(await execute(item))) break;
    } else await Promise.all(pending.map(execute));
    for (const result of results.filter((r) => !r.ok)) printFailure(result);
    return results.every((r) => r.ok);
  }

  async function build(needsOutput: boolean) {
    // Reused only when it passed with these inputs and, when a later check needs its
    // output, `.next` and the service worker still hold exactly that build.
    const key = keyOf(buildStep);
    const swDigest = () =>
      existsSync("public/sw.js") ? sha256(readFileSync("public/sw.js")) : "none";
    const stampMatches = () => {
      try {
        const stamp = JSON.parse(readFileSync(buildStamp, "utf8")) as { key?: string; sw?: string };
        return stamp.key === key && stamp.sw === swDigest();
      } catch {
        return false;
      }
    };
    const pass = reusable("build", key);
    if (pass && (!needsOutput || stampMatches())) {
      outcomes.set("build", reusedOutcome(pass.at, needsOutput ? "; output in .next reused" : ""));
      console.log(`same ${"build".padEnd(14)} reused`);
      return true;
    }
    rmSync(buildStamp, { force: true });
    const result = await run(buildStep);
    const note = settle("build", key, result.ok);
    if (result.ok && !treeChanged) {
      writeFileSync(buildStamp, JSON.stringify({ key, sw: swDigest() }));
    }
    save();
    outcomes.set("build", {
      status: result.ok ? "pass" : "FAIL",
      seconds: result.seconds,
      note: note ?? (pass ? "rebuilt: .next held another build's output" : undefined),
    });
    if (!result.ok) printFailure(result);
    return result.ok;
  }

  /** Whole spec files are reused or run, on both browser projects. */
  async function browser(specs: string[], key: string, toRun: string[]) {
    if (toRun.length === 0) {
      outcomes.set("browser", {
        status: "reused",
        seconds: 0,
        note: `all ${specs.length} spec files: reused, passed earlier with identical inputs`,
      });
      console.log(`same ${"browser".padEnd(14)} reused`);
      return true;
    }
    const reportFile = `${logDir}/browser-report.json`;
    rmSync(reportFile, { force: true });
    const command =
      toRun.length < specs.length ? `${browserCommand} ${toRun.join(" ")}` : browserCommand;
    const result = await run(
      { name: "browser", command: browserCommand, inputs: () => true },
      { PLAYWRIGHT_JSON_OUTPUT_FILE: reportFile },
      command,
    );
    let report: JsonReport = {};
    try {
      report = JSON.parse(readFileSync(reportFile, "utf8")) as JsonReport;
    } catch {
      // No report: every requested spec file stays unproven.
    }
    const perSpec = specOutcomes(report);
    const unexpected = [...perSpec.keys()].filter((file) => !specs.includes(file));
    const unchanged = sameTree(tree);
    let tests = 0;
    let skipped = 0;
    const failed: string[] = [];
    const notes: string[] = [];
    for (const spec of toRun) {
      const outcome = perSpec.get(spec);
      const ok = unexpected.length === 0 && outcome?.ok === true;
      if (!ok) failed.push(spec);
      tests += outcome?.tests ?? 0;
      skipped += outcome?.skipped ?? 0;
      const note = settle(`browser ${spec}`, key, ok, unchanged);
      if (note) notes.push(note.startsWith("passed") ? `${spec} ${note}` : note);
    }
    save();
    const ok = result.ok && failed.length === 0;
    const reusedCount = specs.length - toRun.length;
    outcomes.set("browser", {
      status: ok ? "pass" : "FAIL",
      seconds: result.seconds,
      tests,
      reusedSpecs: { reused: reusedCount, total: specs.length },
      note: [
        `${toRun.length} of ${specs.length} spec files run now${reusedCount ? `, ${reusedCount} reused (passed earlier with identical inputs)` : ""}${skipped ? `, ${skipped} tests skipped` : ""}`,
        ...(unexpected.length
          ? [`spec files the gate does not know: ${unexpected.join(", ")}`]
          : []),
        ...(failed.length
          ? [`failed: ${failed.slice(0, 5).join(", ")}${failed.length > 5 ? " …" : ""}`]
          : []),
        ...new Set(notes),
      ].join(" · "),
    });
    if (!ok) printFailure(result);
    return ok;
  }

  async function runtime() {
    const steps = [warmCacheStep, lighthouse ? lighthouseStep : publicBundlesStep];
    const toRun = steps.filter((step) => {
      const entry = reusable(step.name, keyOf(step));
      if (entry) outcomes.set(step.name, reusedOutcome(entry.at));
      return !entry;
    });
    if (toRun.length === 0) return true;
    return withLocalServer(async (countFile) => {
      for (const step of toRun) {
        const key = keyOf(step);
        const result = await run(step, { TEST_DB_QUERY_COUNT_FILE: countFile });
        outcomes.set(step.name, {
          status: result.ok ? "pass" : "FAIL",
          seconds: result.seconds,
          note: settle(step.name, key, result.ok),
        });
        save();
        if (!result.ok) {
          printFailure(result);
          return false;
        }
      }
      return true;
    });
  }

  let ok = await phase(staticSteps);
  if (ok && !quick) {
    const specs = specFiles(tree.files.keys());
    // One key for the whole suite (see scripts/gate/browser.ts); results kept per spec file.
    const browserKey = keyOf({
      name: "browser",
      command: "pnpm test:e2e",
      inputs: browserInputs,
      needs: ["database", "browsers"],
    });
    const specsToRun = specs.filter((spec) => !reusable(`browser ${spec}`, browserKey));
    const runtimeSteps = [warmCacheStep, lighthouse ? lighthouseStep : publicBundlesStep];
    const needsOutput =
      specsToRun.length > 0 ||
      !reusable(prerenderStep.name, keyOf(prerenderStep)) ||
      runtimeSteps.some((step) => !reusable(step.name, keyOf(step)));
    ok =
      (await build(needsOutput)) &&
      (await phase([prerenderStep])) &&
      (await browser(specs, browserKey, specsToRun)) &&
      (await runtime()) &&
      (await phase([monitoringStep]));
  }
  // A fresh run (nothing reused) that passed every check validates the infrastructure.
  const fresh = [...outcomes.values()].every((outcome) => outcome.status !== "reused");
  if (ok && fresh && !treeChanged && !interrupted && sameTree(tree)) {
    store.verified[scope] = infrastructure;
    if (scope === "verify") store.verified.check = infrastructure;
    save();
  }
  finish();
  if (!ok || treeChanged) process.exitCode = 1;
}

let finished = false;
function finish() {
  if (finished) return;
  finished = true;
  const steps = [...outcomes].map(([name, outcome]) => ({ name, ...outcome }));
  const record: RunRecord = {
    at: startedAt.toISOString(),
    level,
    verdict: verdict(steps, { interrupted, treeChanged }),
    seconds: Math.round((performance.now() - started) / 1000),
    revision,
    treeChanged,
    steps,
  };
  const summary = formatSummary(record);
  console.log(`\n${summary}`);
  writeFileSync(`${logDir}/summary.txt`, `${summary}\n`);
  appendFileSync(`${logDir}/history.jsonl`, `${JSON.stringify(record)}\n`);
}

function stopChildren() {
  for (const child of children) {
    try {
      if (child.pid) process.kill(-child.pid, "SIGTERM");
    } catch {
      // Already gone.
    }
  }
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (interrupted) return;
    interrupted = true;
    // Both are quick (no subprocess): a package manager may end this process soon after.
    stopChildren();
    finish();
    process.exit(130);
  });
}

main().catch((error: unknown) => {
  console.error("Verification could not run:", error instanceof Error ? error.message : error);
  stopChildren();
  process.exitCode = 1;
  finish();
});
