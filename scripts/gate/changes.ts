/**
 * Change set and related-test selection for development checkpoints.
 *
 * Vitest's `related` mode runs every unit and integration test that imports a changed
 * file directly or transitively (integration tests import the code they test). What the
 * import graph cannot see selects the full suites instead.
 */
import { execFileSync } from "node:child_process";

import { inside } from "./inputs";

function git(args: string[], cwd: string): string | null {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

/**
 * Committed on the branch, staged, unstaged, deleted and untracked files since `main`.
 * Without rename detection, a moved file reports its old path too (as deleted).
 */
export function changedFiles(cwd = process.cwd()): string[] | null {
  const base =
    git(["merge-base", "main", "HEAD"], cwd) ?? git(["merge-base", "origin/main", "HEAD"], cwd);
  if (!base) return null;
  const diff = git(["diff", "--name-only", "--no-renames", base], cwd);
  const untracked = git(["ls-files", "--others", "--exclude-standard"], cwd);
  if (diff === null || untracked === null) return null;
  return [...new Set([...diff.split("\n"), ...untracked.split("\n")].filter(Boolean))].sort();
}

/**
 * Files the import graph does not show but every test depends on: manifests, test and
 * TypeScript configuration, setup files, and migrations (run by the integration setup).
 */
export function selectsEverything(file: string): boolean {
  return (
    [
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      ".nvmrc",
      "tsconfig.json",
      "vitest.config.mts",
      "tests/setup-unit.ts",
      "tests/setup-integration.ts",
    ].includes(file) || inside(file, "src/db/migrations")
  );
}

const CODE = /\.([cm]?[jt]sx?|json)$/;

export type Selection =
  { mode: "all"; reason: string } | { mode: "none" } | { mode: "related"; files: string[] };

export function selectTests(
  changed: string[] | null,
  exists: (file: string) => boolean,
): Selection {
  if (changed === null) return { mode: "all", reason: "no main branch to compare with" };
  const broad = changed.find(selectsEverything);
  if (broad) return { mode: "all", reason: `${broad} changed` };
  const code = changed.filter((file) => CODE.test(file));
  const deleted = code.find((file) => !exists(file));
  if (deleted) return { mode: "all", reason: `${deleted} was deleted` };
  return code.length ? { mode: "related", files: code } : { mode: "none" };
}
