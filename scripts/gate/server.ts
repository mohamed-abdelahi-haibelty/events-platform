/**
 * The local server the performance checks (warm cache, public bundles, Lighthouse)
 * measure: the production test build started by scripts/start-e2e.ts against fresh
 * browser fixtures, with every database statement counted in a temporary file. Shared
 * by the local gate (scripts/verify.ts) and the CI runtime job (scripts/ci/runtime.ts).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const LOCAL_BASE_URL = "http://localhost:3000";

export type LocalServer = {
  /** File the test database helper appends one line to per statement. */
  countFile: string;
  server: ChildProcess;
  stop: () => Promise<void>;
};

/**
 * Starts the server in its own process group and resolves once `/api/health` answers.
 * `track` receives the process right away, so a caller can stop it on an interrupt.
 */
export async function startLocalServer(
  track?: (server: ChildProcess) => void,
): Promise<LocalServer> {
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
  track?.(server);
  const stop = async () => {
    // Own process group, so the whole tree (pnpm → tsx → next) stops.
    if (server.pid && server.exitCode === null) {
      try {
        process.kill(-server.pid, "SIGTERM");
      } catch {
        // Already gone.
      }
    }
    await rm(directory, { recursive: true, force: true });
  };
  try {
    const deadline = Date.now() + 60_000;
    for (;;) {
      const up = await fetch(`${LOCAL_BASE_URL}/api/health`).then(
        (response) => response.ok,
        () => false,
      );
      if (up) break;
      if (Date.now() > deadline) throw new Error("Local server did not start for Lighthouse.");
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  } catch (error) {
    await stop();
    throw error;
  }
  return { countFile, server, stop };
}
