/**
 * `pnpm test:related`: the unit and integration tests affected by the current change
 * (everything that differs from `main`, uncommitted files included), without coverage.
 * For development checkpoints only; `pnpm check` and `pnpm verify` still run every test.
 * Extra arguments are passed to Vitest.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

import { changedFiles, selectTests } from "./gate/changes";

const selection = selectTests(changedFiles(), existsSync);
const projects = ["--project", "unit", "--project", "integration"];
const extra = process.argv.slice(2);
let args: string[];
if (selection.mode === "none") {
  console.log("No code changed since main: no related tests.");
  process.exit(0);
} else if (selection.mode === "all") {
  console.log(`Running every test: ${selection.reason}.`);
  args = ["run", ...projects, ...extra];
} else {
  console.log(`Tests related to ${selection.files.length} changed file(s).`);
  args = ["related", "--run", "--passWithNoTests", ...projects, ...extra, ...selection.files];
}
const result = spawnSync("pnpm", ["exec", "vitest", ...args], { stdio: "inherit" });
process.exitCode = result.status ?? 1;
