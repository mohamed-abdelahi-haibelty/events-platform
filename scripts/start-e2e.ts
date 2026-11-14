import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { prepareTestDatabase } from "./prepare-test-db";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
async function main() {
  // Validated as a disposable loopback _test database. Browser runs start with fresh
  // fixtures; integration runs create separate databases.
  const url = await prepareTestDatabase();
  const child = spawn("pnpm", ["start", "--hostname", "localhost"], {
    stdio: "inherit",
    env: {
      ...process.env,
      APP_ENV: "test",
      E2E_TEST_MODE: "1",
      DATABASE_URL: url,
      BETTER_AUTH_SECRET: process.env.E2E_AUTH_SECRET ?? "",
      BETTER_AUTH_URL: "http://localhost:3000",
    },
  });
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => child.kill(signal));
  child.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
}
main().catch(() => {
  console.error("Local browser test server failed to start.");
  process.exitCode = 1;
});
