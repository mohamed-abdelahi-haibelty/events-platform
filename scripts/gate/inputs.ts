/**
 * Input fingerprints for the quality gate's result reuse.
 *
 * A step's key is a hash of every repository file its predicate selects (path and
 * content), the files every step depends on (manifests, lockfile, the gate itself) and
 * facts about the environment (Node, OS, local env files, environment variables the
 * code refers to, the step's command). A reused result is valid only for an identical
 * key, so predicates are deliberately wide: when in doubt a file is an input.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { arch, platform, release } from "node:os";

/** Bump to invalidate every stored result when the key scheme changes. */
const KEY_VERSION = "1";

/**
 * Content digest per file (keys), modification times (to notice an edit that was
 * reverted while a check ran) and the text files' contents (to find env var names).
 */
export type Snapshot = { files: Map<string, string>; mtimes: Map<string, number>; text: string };
export type Predicate = (file: string) => boolean;

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const TEXT = /\.([cm]?[jt]sx?|json|ya?ml|sql|css|md|txt|html|xml|webmanifest)$/;

/** Tracked and untracked, non-ignored files: the complete current source state. */
export function repositoryFiles(cwd = process.cwd()): string[] {
  const out = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    {
      cwd,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  return [...new Set(out.split("\0").filter(Boolean))].filter((file) => existsSync(file)).sort();
}

export function snapshot(files = repositoryFiles()): Snapshot {
  const digests = new Map<string, string>();
  const mtimes = new Map<string, number>();
  const text: string[] = [];
  for (const file of files) {
    const content = readFileSync(file);
    digests.set(file, sha256(content));
    mtimes.set(file, statSync(file).mtimeMs);
    if (TEXT.test(file)) text.push(content.toString("utf8"));
  }
  return { files: digests, mtimes, text: text.join("\n") };
}

/**
 * True when no file was added, removed, changed or rewritten since `before`. A file
 * created and deleted again in between is not seen.
 */
export function sameTree(before: Snapshot, after = snapshot()): boolean {
  if (before.files.size !== after.files.size) return false;
  for (const [file, digest] of before.files) {
    if (after.files.get(file) !== digest) return false;
    if (after.mtimes.get(file) !== before.mtimes.get(file)) return false;
  }
  return true;
}

export function inputKey(state: Snapshot, inputs: Predicate, facts: readonly string[]): string {
  const hash = createHash("sha256");
  hash.update(`version\0${KEY_VERSION}\n`);
  for (const fact of facts) hash.update(`fact\0${fact}\n`);
  for (const [file, digest] of state.files) {
    if (isGlobalInput(file) || inputs(file)) hash.update(`${file}\0${digest}\n`);
  }
  return hash.digest("hex");
}

export const inside = (file: string, ...folders: string[]) =>
  folders.some((folder) => file === folder || file.startsWith(`${folder}/`));

/** Dependencies, toolchain and the gate's own code: part of every key. */
export function isGlobalInput(file: string): boolean {
  return (
    ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", ".npmrc", ".nvmrc"].includes(file) ||
    file === "scripts/verify.ts" ||
    (inside(file, "scripts/gate") && !isTestFile(file))
  );
}

/**
 * The gate, its selection logic and the test infrastructure every result depends on. A
 * change to any of these makes `--resume` run everything once (a fresh full pass), so
 * such a change is never validated only by results recorded before it.
 */
export function isGateInfrastructure(file: string): boolean {
  return (
    isGlobalInput(file) ||
    [
      "scripts/related.ts",
      "tsconfig.json",
      "vitest.config.mts",
      "playwright.config.ts",
      "playwright.observability.config.ts",
      "lighthouserc.cjs",
      "tests/setup-unit.ts",
      "tests/setup-integration.ts",
      "tests/helpers/db.ts",
      "scripts/start-e2e.ts",
      "scripts/prepare-test-db.ts",
      "scripts/lighthouse.ts",
    ].includes(file)
  );
}

export const isDoc = (file: string) =>
  file.endsWith(".md") || inside(file, "docs", ".github", ".husky");

export const isTestFile = (file: string) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(file);

/** Browser, monitoring, load and deployment suites and their tool configuration. */
export const isBrowserOnly = (file: string) =>
  inside(file, "tests/e2e", "tests/observability", "tests/load", "tests/deployment") ||
  /^playwright(\.[a-z]+)?\.config\.ts$/.test(file) ||
  file === "lighthouserc.cjs";

/** Everything that can change the production build's output. */
export function isBuildInput(file: string): boolean {
  if (isDoc(file) || isTestFile(file) || inside(file, "tests")) return false;
  return (
    ![
      "vitest.config.mts",
      "eslint.config.mjs",
      "lighthouserc.cjs",
      ".prettierrc",
      ".prettierrc.json",
      ".prettierignore",
      ".lintstagedrc.json",
    ].includes(file) && !/^playwright(\.[a-z]+)?\.config\.ts$/.test(file)
  );
}

/**
 * Facts every key includes. Environment variables are included when their name occurs
 * anywhere in the repository's text, so a variable the code or a tool config reads is
 * covered without a hand-kept list; values are hashed, never printed.
 */
export function environmentFacts(
  state: Snapshot,
  env: Record<string, string | undefined> = process.env,
  now = new Date(),
): string[] {
  const names = new Set(state.text.match(/\b[A-Z][A-Z0-9_]{2,}\b/g) ?? []);
  const variables = Object.keys(env)
    .filter((name) => names.has(name))
    .sort()
    .map((name) => `${name}=${sha256(env[name] ?? "")}`);
  const envFiles = readdirSync(".")
    .filter((file) => /^\.env/.test(file) && !state.files.has(file))
    .sort()
    .map((file) => `${file}:${sha256(readFileSync(file))}`);
  return [
    // Tests read the clock (reminder windows, "this month", fixtures relative to today):
    // a result holds only on the UTC day it was recorded.
    `date ${now.toISOString().slice(0, 10)}`,
    `node ${process.version}`,
    `os ${platform()} ${arch()} ${release()}`,
    `env-files ${envFiles.join(",")}`,
    `env ${sha256(variables.join("\n"))}`,
  ];
}
