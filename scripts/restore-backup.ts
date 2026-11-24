import { execFileSync, spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { Decrypter } from "age-encryption";

const psqlArgs = ["--no-psqlrc", "--no-password", "--quiet", "--set", "ON_ERROR_STOP=1"];
const target = { ...process.env, PGSERVICE: "hec-restore-target" };

function targetRevision() {
  return execFileSync(
    "psql",
    [
      ...psqlArgs,
      "--tuples-only",
      "--no-align",
      "--command",
      `
      select case when current_database() like 'hec_restore_%'
        and not exists (select 1 from public."user")
        and not exists (select 1 from public.events)
        then (select hash from drizzle.__drizzle_migrations order by created_at desc limit 1)
        else '' end
    `,
    ],
    { env: target, stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" },
  ).trim();
}

async function decompressed(path: string, identity: string) {
  const decrypter = new Decrypter();
  decrypter.addIdentity(identity);
  const source = Readable.toWeb(createReadStream(path)) as ReadableStream<Uint8Array>;
  const archive = Readable.fromWeb(
    (await decrypter.decrypt(source)) as unknown as Parameters<typeof Readable.fromWeb>[0],
  );
  const gzip = createGunzip();
  archive.once("error", (error: Error) => gzip.destroy(error));
  gzip.once("close", () => archive.destroy());
  return archive.pipe(gzip);
}

async function main() {
  const path = process.argv[2];
  if (!path || process.stdin.isTTY)
    throw new Error("Use an archive argument and pipe the recovery key through stdin");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const bytes of process.stdin) {
    const chunk = Buffer.from(bytes);
    size += chunk.byteLength;
    if (size > 1024) throw new Error("Recovery key was too large");
    chunks.push(chunk);
  }
  const identity = Buffer.concat(chunks).toString("utf8").trim();
  const revision = targetRevision();
  if (!/^[a-f0-9]{64}$/.test(revision))
    throw new Error("Use a fresh, migrated hec_restore_* database");

  const scratch = await mkdtemp(join(tmpdir(), "hec-restore-"));
  try {
    const encrypted = join(scratch, "database.age");
    await copyFile(path, encrypted);
    const verified = await decompressed(encrypted, identity);
    let header = "";
    for await (const bytes of verified) {
      if (!header.includes("\n")) header += Buffer.from(bytes).toString("utf8").slice(0, 120);
    }
    if (header.split("\n")[0] !== `-- HEC COPY archive v1, migration ${revision}`)
      throw new Error("Archive and target migration revisions differ");

    const archive = await decompressed(encrypted, identity);
    const child = spawn("psql", psqlArgs, { env: target, stdio: ["pipe", "ignore", "ignore"] });
    await Promise.all([
      pipeline(archive, child.stdin),
      new Promise<void>((resolve, reject) => {
        child.once("error", reject);
        child.once("exit", (status) =>
          status === 0 ? resolve() : reject(new Error("Database restore failed")),
        );
      }),
    ]);
    console.info("Encrypted backup restored and table row counts verified.");
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

main().catch(() => {
  console.error("Recovery failed. Confirm the archive, key, target schema and database service.");
  process.exitCode = 1;
});
