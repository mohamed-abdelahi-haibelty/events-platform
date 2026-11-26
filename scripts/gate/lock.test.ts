import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { acquireLock, releaseLock, type LockInfo } from "./lock";

const dir = mkdtempSync(join(tmpdir(), "gate-lock-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const info = (pid: number): LockInfo => ({
  pid,
  project: "p",
  command: "verify",
  startedAt: "2026-11-25T00:00:00Z",
});
const read = (path: string) => JSON.parse(readFileSync(path, "utf8")) as LockInfo;

describe("machine lock", () => {
  it("takes a free lock and releases only its own", async () => {
    const path = join(dir, "free.lock");
    await acquireLock(path, info(1), {
      isAlive: () => true,
      sleep: async () => {},
      onWait: () => {},
    });
    expect(read(path).pid).toBe(1);
    releaseLock(path, 2);
    expect(existsSync(path)).toBe(true);
    releaseLock(path, 1);
    expect(existsSync(path)).toBe(false);
  });

  it("waits for a live holder, reporting it once", async () => {
    const path = join(dir, "busy.lock");
    writeFileSync(path, JSON.stringify(info(7)));
    const waits: unknown[] = [];
    let polls = 0;
    await acquireLock(path, info(8), {
      isAlive: () => true,
      onWait: (holder) => waits.push(holder),
      sleep: async () => {
        if (++polls === 3) rmSync(path);
      },
    });
    expect(waits).toHaveLength(1);
    expect(read(path).pid).toBe(8);
  });

  it("replaces the lock of a process that no longer runs", async () => {
    const path = join(dir, "stale.lock");
    writeFileSync(path, JSON.stringify(info(9)));
    await acquireLock(path, info(10), {
      isAlive: (pid) => pid !== 9,
      sleep: async () => {},
      onWait: () => {},
    });
    expect(read(path).pid).toBe(10);
  });

  it("never removes a lock it cannot read", async () => {
    const path = join(dir, "foreign.lock");
    writeFileSync(path, "not json");
    let polls = 0;
    const waits: unknown[] = [];
    await acquireLock(path, info(11), {
      isAlive: () => false,
      onWait: (holder) => waits.push(holder),
      sleep: async () => {
        if (++polls === 2) rmSync(path);
      },
    });
    expect(waits).toEqual(["not json"]);
    expect(read(path).pid).toBe(11);
  });
});
