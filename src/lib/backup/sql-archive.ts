import { Readable } from "node:stream";
import { createGzip } from "node:zlib";
import { Encrypter } from "age-encryption";
import type { PoolClient } from "pg";
import { to as copyTo } from "pg-copy-streams";

export type ExportTable = {
  name: string;
  columns: string[];
  dependsOn: string[];
};

export function orderTables(tables: readonly ExportTable[]) {
  const ordered: ExportTable[] = [];
  const pending = new Map(tables.map((table) => [table.name, table]));
  while (pending.size) {
    const ready = [...pending.values()].filter((table) =>
      table.dependsOn.every((parent) => parent === table.name || !pending.has(parent)),
    );
    if (!ready.length) throw new Error("Backup schema has a cycle between tables");
    for (const table of ready) {
      ordered.push(table);
      pending.delete(table.name);
    }
  }
  return ordered;
}

const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;

async function* archiveSql(client: PoolClient, signal: AbortSignal) {
  const { rows } = await client.query<ExportTable>(`
    select c.relname as name,
      array(select a.attname::text from pg_attribute a
        where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
        order by a.attnum) as columns,
      array(select ref.relname::text from pg_constraint fk join pg_class ref on ref.oid = fk.confrelid
        where fk.conrelid = c.oid and fk.contype = 'f') as "dependsOn"
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relispartition
      and c.relname not in ('test_mailbox', 'test_push_mailbox')
    order by c.relname
  `);
  if (!rows.length) throw new Error("Backup source has no application tables");
  const revisionResult = await client.query<{ hash: string }>(
    "select hash from drizzle.__drizzle_migrations order by created_at desc limit 1",
  );
  const revision = revisionResult.rows[0]?.hash;
  if (!revision || !/^[a-f0-9]{64}$/.test(revision))
    throw new Error("Missing backup schema revision");

  yield Buffer.from(
    `-- HEC COPY archive v1, migration ${revision}\nBEGIN;\nSET LOCAL search_path = pg_catalog;\n`,
  );
  for (const { name, columns } of orderTables(rows)) {
    signal.throwIfAborted();
    const table = `public.${quote(name)}`;
    const fields = columns.map(quote).join(", ");
    const copy = client.query(copyTo(`COPY ${table} (${fields}) TO STDOUT`));
    const abort = () => copy.destroy(new Error("Backup deadline exceeded"));
    signal.addEventListener("abort", abort, { once: true });
    try {
      let count = 0;
      yield Buffer.from(`COPY ${table} (${fields}) FROM STDIN;\n`);
      for await (const chunk of copy) {
        const bytes = Buffer.from(chunk);
        for (const byte of bytes) if (byte === 10) count += 1;
        yield bytes;
      }
      yield Buffer.from(
        `\\.\nDO $hec$ BEGIN IF (SELECT count(*) FROM ${table}) <> ${count} THEN RAISE EXCEPTION 'Backup row count check failed'; END IF; END $hec$;\n`,
      );
    } finally {
      signal.removeEventListener("abort", abort);
      copy.destroy();
    }
  }
  yield Buffer.from("COMMIT;\n");
}

/** Exports one consistent database snapshot and emits only encrypted bytes. */
export async function encryptedArchive(client: PoolClient, recipient: string, signal: AbortSignal) {
  const encryptor = new Encrypter();
  encryptor.addRecipient(recipient);
  const source = Readable.from(archiveSql(client, signal));
  const gzip = createGzip();
  source.once("error", (error: Error) => gzip.destroy(error));
  gzip.once("close", () => source.destroy());
  const zipped = Readable.toWeb(source.pipe(gzip)) as ReadableStream<Uint8Array>;
  return encryptor.encrypt(zipped);
}
