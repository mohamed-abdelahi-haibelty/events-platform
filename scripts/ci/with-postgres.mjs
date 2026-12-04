/**
 * CI only: runs a command while 127.0.0.1:5432 forwards to the Postgres service.
 *
 * Jobs inside the Playwright container reach their Postgres service as the host
 * `postgres`, but the test helpers accept only a loopback database (tests/helpers/db.ts),
 * so tests can never point at a real database. The forward keeps that rule intact.
 *
 *   node scripts/ci/with-postgres.mjs "pnpm exec playwright test"
 */
import { spawn } from "node:child_process";
import { connect, createServer } from "node:net";

const command = process.argv.slice(2).join(" ");
if (!command) {
  console.error("Pass the command to run.");
  process.exit(2);
}
const target = {
  host: process.env.POSTGRES_SERVICE_HOST ?? "postgres",
  port: Number(process.env.POSTGRES_SERVICE_PORT ?? 5432),
};

const forward = createServer((client) => {
  const service = connect(target);
  const close = () => {
    client.destroy();
    service.destroy();
  };
  client.on("error", close);
  service.on("error", close);
  client.pipe(service).pipe(client);
});

forward.listen(5432, "127.0.0.1", () => {
  const child = spawn(command, { shell: true, stdio: "inherit" });
  child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
});
