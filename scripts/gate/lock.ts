/**
 * Machine-wide lock for heavy verification, shared with other local projects' gates that
 * use the same file and format (`~/.cache/dev-gate.lock`, `{ pid, project, command,
 * startedAt }`), so two heavy runs never overlap on this machine.
 *
 * The lock appears complete or not at all (written to a temporary file, then hard-linked).
 * A lock whose process is gone is removed; a lock that cannot be read is never removed
 * automatically (the gate keeps waiting and says which file to delete).
 */
import { linkSync, readFileSync, rmSync, writeFileSync } from "node:fs";

export type LockInfo = { pid: number; project: string; command: string; startedAt: string };
export type LockDeps = {
  isAlive: (pid: number) => boolean;
  sleep: (ms: number) => Promise<void>;
  /** Called once per distinct holder while waiting. */
  onWait: (holder: LockInfo | string) => void;
};

function readHolder(path: string): LockInfo | string | null {
  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    return null;
  }
  try {
    const info = JSON.parse(raw) as Partial<LockInfo>;
    return typeof info.pid === "number" ? (info as LockInfo) : raw;
  } catch {
    return raw;
  }
}

function tryCreate(path: string, info: LockInfo): boolean {
  const temporary = `${path}.${info.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify(info));
  try {
    linkSync(temporary, path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  } finally {
    rmSync(temporary, { force: true });
  }
}

export async function acquireLock(path: string, info: LockInfo, deps: LockDeps, pollMs = 2_000) {
  let reported: string | undefined;
  for (;;) {
    if (tryCreate(path, info)) return;
    const holder = readHolder(path);
    if (holder === null) continue;
    if (typeof holder !== "string" && !deps.isAlive(holder.pid)) {
      // Re-read: keep a lock that another process took in the meantime.
      const again = readHolder(path);
      if (typeof again !== "string" && again?.pid === holder.pid) rmSync(path, { force: true });
      continue;
    }
    const id = typeof holder === "string" ? holder : `${holder.pid}`;
    if (id !== reported) {
      reported = id;
      deps.onWait(holder);
    }
    await deps.sleep(pollMs);
  }
}

export function releaseLock(path: string, pid: number) {
  const holder = readHolder(path);
  if (typeof holder !== "string" && holder?.pid === pid) rmSync(path, { force: true });
}

export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}
