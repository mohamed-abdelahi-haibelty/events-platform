import { Decrypter, generateX25519Identity, identityToRecipient } from "age-encryption";
import { gunzipSync } from "node:zlib";
import { Pool } from "pg";
import { afterAll, beforeEach, expect, inject, test, vi } from "vitest";

import { encryptedArchive, orderTables } from "@/lib/backup/sql-archive";
import { backupHealth, readBackupState, writeBackupState } from "@/lib/backup/status";
import { expiredBackups } from "@/lib/backup/weekly";

import { createTestDatabase, getTestDatabaseUrl } from "../helpers/db";
import { createUser } from "../helpers/factories";

vi.mock("server-only", () => ({}));

const databaseName = inject("databaseName");
const { db, reset, close } = createTestDatabase(databaseName);
const now = new Date("2026-11-24T08:00:00Z");
beforeEach(reset);
afterAll(close);

test("archives a read-only snapshot as age-encrypted gzip with copy data and row checks", async () => {
  await createUser(db, { name: "Backup drill participant", email: "backup-drill@example.test" });
  const url = new URL(getTestDatabaseUrl());
  url.pathname = `/${databaseName}`;
  const pool = new Pool({ connectionString: url.href });
  const client = await pool.connect();
  try {
    await client.query("begin isolation level repeatable read read only");
    const identity = await generateX25519Identity();
    const recipient = await identityToRecipient(identity);
    const ciphertext = Buffer.from(
      await new Response(
        await encryptedArchive(client, recipient, AbortSignal.timeout(8000)),
      ).arrayBuffer(),
    );
    expect(ciphertext.includes("backup-drill@example.test")).toBe(false);
    const decrypter = new Decrypter();
    decrypter.addIdentity(identity);
    const sql = gunzipSync(await decrypter.decrypt(ciphertext)).toString();
    expect(sql).toMatch(/^-- HEC COPY archive v1, migration [a-f0-9]{64}/);
    expect(sql).toContain('COPY public."user"');
    expect(sql).toContain("backup-drill@example.test");
    expect(sql).toContain('SELECT count(*) FROM public."user") <> 1');
    expect(sql).toContain("\\.");
    expect(sql).toContain("COMMIT;");
  } finally {
    client.release(true);
    await pool.end();
  }
});

test("orders parents first and fails closed on a dependency cycle", () => {
  const parent = { name: "parent", columns: ["id"], dependsOn: ["parent"] };
  const child = { name: "child", columns: ["id"], dependsOn: ["parent"] };
  expect(orderTables([child, parent])).toEqual([parent, child]);
  expect(() => orderTables([child, { ...parent, dependsOn: ["child"] }])).toThrow("cycle");
});

test("retains only the latest eight weekly archives and leaves other blobs alone", () => {
  const paths = Array.from(
    { length: 10 },
    (_, index) => `backups/events-2026-W${String(index + 1).padStart(2, "0")}.sql.gz.age`,
  );
  expect(expiredBackups([...paths, "backups/events-manual.age", "different-file"])).toEqual([
    paths[1],
    paths[0],
  ]);
});

test("reports staleness and failure independently of the last successful backup", async () => {
  expect(backupHealth(await readBackupState(db), now)).toEqual({ stale: true, failed: false });
  const lastSuccess = { at: "2026-11-17T08:00:00.000Z", bytes: 50 };
  await writeBackupState(db, { at: now.toISOString(), outcome: "failed", lastSuccess });
  expect(await readBackupState(db)).toMatchObject({ lastSuccess });
  expect(backupHealth(await readBackupState(db), now)).toEqual({ stale: false, failed: true });
  expect(backupHealth(await readBackupState(db), new Date("2026-11-26T08:00:00Z"))).toEqual({
    stale: true,
    failed: true,
  });
});
