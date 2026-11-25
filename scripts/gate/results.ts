/**
 * Result store, verdict and summary of the quality gate.
 *
 * Only a completed, successful step is stored, under the key of the exact inputs it ran
 * with, and only while the source tree is unchanged since the run started. Failures are
 * remembered separately so that a later pass with identical inputs is reported as
 * possibly flaky instead of silently replacing the failure.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

export type Status = "pass" | "cached" | "FAIL" | "not run";
export type Outcome = {
  status: Status;
  seconds: number;
  tests?: number | undefined;
  note?: string | undefined;
};
type Entry = { key: string; at: string };
export type Store = { passes: Record<string, Entry[]>; failures: Record<string, string[]> };

/** Several keys per check, so returning to an earlier state (a revert) is reused too. */
const KEEP = 4;

export function emptyStore(): Store {
  return { passes: {}, failures: {} };
}

export function loadStore(path: string): Store {
  if (!existsSync(path)) return emptyStore();
  try {
    const data = JSON.parse(readFileSync(path, "utf8")) as Partial<Store>;
    if (typeof data.passes !== "object" || typeof data.failures !== "object") return emptyStore();
    return { passes: data.passes ?? {}, failures: data.failures ?? {} };
  } catch {
    return emptyStore();
  }
}

export function saveStore(path: string, store: Store) {
  writeFileSync(`${path}.tmp`, JSON.stringify(store));
  renameSync(`${path}.tmp`, path);
}

export function findPass(store: Store, id: string, key: string): Entry | undefined {
  return store.passes[id]?.find((entry) => entry.key === key);
}

/** Records a pass; returns true when the same inputs failed before (possibly flaky). */
export function recordPass(store: Store, id: string, key: string, at: Date): boolean {
  const others = (store.passes[id] ?? []).filter((entry) => entry.key !== key);
  store.passes[id] = [{ key, at: at.toISOString() }, ...others].slice(0, KEEP);
  const failed = store.failures[id]?.includes(key) ?? false;
  if (failed) store.failures[id] = (store.failures[id] ?? []).filter((k) => k !== key);
  return failed;
}

export function recordFailure(store: Store, id: string, key: string) {
  store.passes[id] = (store.passes[id] ?? []).filter((entry) => entry.key !== key);
  store.failures[id] = [key, ...(store.failures[id] ?? []).filter((k) => k !== key)].slice(0, KEEP);
}

export type Verdict = "PASSED" | "FAILED" | "INTERRUPTED";

/** PASSED only when every planned check passed now or has a valid result for these inputs. */
export function verdict(
  outcomes: readonly Outcome[],
  run: { interrupted: boolean; treeChanged: boolean },
): Verdict {
  if (run.interrupted) return "INTERRUPTED";
  if (run.treeChanged) return "FAILED";
  return outcomes.length > 0 && outcomes.every((o) => o.status === "pass" || o.status === "cached")
    ? "PASSED"
    : "FAILED";
}

/** Vitest prints `Tests  2 failed | 1949 passed (1951)`; Playwright's dot prints `10 passed`. */
export function countTests(log: string): number | undefined {
  const vitest = /^\s*Tests\s+.*\((\d+)\)\s*$/m.exec(log);
  if (vitest) return Number(vitest[1]);
  const counts = [...log.matchAll(/^\s*(\d+) (passed|failed|flaky)\b/gm)];
  return counts.length ? counts.reduce((sum, match) => sum + Number(match[1]), 0) : undefined;
}

export type RunRecord = {
  at: string;
  level: string;
  verdict: Verdict;
  seconds: number;
  revision: string;
  treeChanged: boolean;
  steps: Array<Outcome & { name: string }>;
};

export function formatSummary(run: RunRecord): string {
  const ran = run.steps.filter((s) => s.status === "pass" || s.status === "FAIL").length;
  const reused = run.steps.filter((s) => s.status === "cached").length;
  const tests = run.steps.reduce((sum, s) => sum + (s.status === "cached" ? 0 : (s.tests ?? 0)), 0);
  const when = run.at.slice(0, 16).replace("T", " ");
  const head = `${run.verdict} in ${run.seconds}s (${run.level}) · ${ran} checks run, ${reused} reused · ${tests} tests run · rev ${run.revision} · ${when} UTC`;
  const width = Math.max(...run.steps.map((s) => s.name.length), 8) + 2;
  const lines = run.steps.map((s) => {
    const tests = s.tests !== undefined && s.status !== "cached" ? `${s.tests} tests` : "";
    const detail = [tests, s.note].filter(Boolean).join(" · ");
    return `  ${s.name.padEnd(width)}${s.status.padEnd(9)}${`${s.seconds}s`.padStart(6)}  ${detail}`.trimEnd();
  });
  const notes = run.treeChanged
    ? [
        "  Sources changed during the run: checks that finished afterwards were not kept; run the gate again.",
      ]
    : [];
  return [head, ...lines, ...notes].join("\n");
}
