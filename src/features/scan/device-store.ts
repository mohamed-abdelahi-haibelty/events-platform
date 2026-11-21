import { openOfflineDb, type OfflineSchema } from "@/lib/pwa/idb";
import type { IDBPDatabase, IDBPTransaction } from "idb";

import type {
  ManifestEntry,
  ManifestPage,
  OfflineAttempt,
  QueuedScan,
  ScannerManifest,
  ScannerSession,
  ScanProof,
  SyncItem,
} from "@/lib/pwa/scanner-types";

const SESSION = "scanner-session";
const DEVICE = "scanner-device";

export type DeviceScope = { key: string; accountId: string; generation: string };

export class ScannerAccessChanged extends Error {}

async function withDb<T>(run: (db: IDBPDatabase<OfflineSchema>) => Promise<T>) {
  const db = await openOfflineDb();
  try {
    return await run(db);
  } finally {
    db.close();
  }
}

function scopeKey(accountId: string, eventId: string) {
  return `${accountId}/${eventId}`;
}

function entryKey(scope: DeviceScope, registrationId: string) {
  return `${scope.key}/${registrationId}`;
}

function usedKey(scope: DeviceScope, registrationId: string, dayId: string) {
  return `${entryKey(scope, registrationId)}/${dayId}`;
}

const wipeStores = ["meta", "manifest", "checkins_local"] as const;

async function wipeEvent(
  tx: IDBPTransaction<OfflineSchema, typeof wipeStores, "readwrite">,
  key: string,
) {
  for (const name of ["manifest", "checkins_local"] as const) {
    let cursor = await tx.objectStore(name).index("scope").openCursor(key);
    while (cursor) {
      await cursor.delete();
      cursor = await cursor.continue();
    }
  }
  await tx.objectStore("meta").delete(key);
}

export function expireScannerManifests(now = Date.now()) {
  return withDb(async (db) => {
    const tx = db.transaction(wipeStores, "readwrite");
    for (const meta of await tx.objectStore("meta").getAll()) {
      if (meta.kind === "manifest" && meta.expiresAt <= now) await wipeEvent(tx, meta.key);
    }
    await tx.done;
  });
}

export function wipeScannerManifest(scope: DeviceScope) {
  return withDb(async (db) => {
    const tx = db.transaction(wipeStores, "readwrite");
    const session = await tx.objectStore("meta").get(SESSION);
    if (isCurrent(session?.kind === "session" ? session : undefined, scope))
      await wipeEvent(tx, scope.key);
    await tx.done;
  });
}

function isCurrent(session: ScannerSession | undefined, scope: DeviceScope) {
  return session?.accountId === scope.accountId && session.generation === scope.generation;
}

/**
 * Online scanner pages supply the authenticated account. The data-free offline shell
 * can open only the last active account, and can never reactivate a signed-out one.
 */
export async function openScannerScope(eventId: string, accountId?: string) {
  await expireScannerManifests();
  return withDb(async (db) => {
    const tx = db.transaction(wipeStores, "readwrite");
    const meta = tx.objectStore("meta");
    const stored = await meta.get(SESSION);
    let session = stored?.kind === "session" ? stored : undefined;
    if (accountId && session?.accountId !== accountId) {
      await Promise.all([
        tx.objectStore("manifest").clear(),
        tx.objectStore("checkins_local").clear(),
        meta.clear(),
      ]);
      session = { key: SESSION, kind: "session", accountId, generation: crypto.randomUUID() };
      await meta.put(session);
    }
    await tx.done;
    if (!session?.accountId) return null;
    return {
      key: scopeKey(session.accountId, eventId),
      accountId: session.accountId,
      generation: session.generation,
    };
  });
}

export function readDeviceState(scope: DeviceScope) {
  return withDb(async (db) => {
    const tx = db.transaction(["meta", "queue"]);
    const [session, manifest, queue] = await Promise.all([
      tx.objectStore("meta").get(SESSION),
      tx.objectStore("meta").get(scope.key),
      tx.objectStore("queue").index("scope").getAll(scope.key),
    ]);
    await tx.done;
    if (!isCurrent(session?.kind === "session" ? session : undefined, scope))
      throw new ScannerAccessChanged();
    return {
      manifest: manifest?.kind === "manifest" && manifest.expiresAt > Date.now() ? manifest : null,
      queue,
    };
  });
}

export function readScanFacts(scope: DeviceScope, registrationId: string, dayId: string) {
  return withDb(async (db) => {
    const tx = db.transaction(["meta", "manifest", "checkins_local"]);
    const [session, manifest, registration, local] = await Promise.all([
      tx.objectStore("meta").get(SESSION),
      tx.objectStore("meta").get(scope.key),
      tx.objectStore("manifest").get(entryKey(scope, registrationId)),
      tx.objectStore("checkins_local").get(usedKey(scope, registrationId, dayId)),
    ]);
    await tx.done;
    if (!isCurrent(session?.kind === "session" ? session : undefined, scope))
      throw new ScannerAccessChanged();
    return {
      manifest: manifest?.kind === "manifest" && manifest.expiresAt > Date.now() ? manifest : null,
      registration,
      local,
    };
  });
}

export function queueScan(
  scope: DeviceScope,
  eventId: string,
  attempt: Omit<OfflineAttempt, "deviceId" | "method"> & ScanProof,
) {
  return withDb(async (db) => {
    const tx = db.transaction(["meta", "manifest", "checkins_local", "queue"], "readwrite");
    const meta = tx.objectStore("meta");
    const local = tx.objectStore("checkins_local");
    const key = usedKey(scope, attempt.registrationId, attempt.eventDayId);
    const [session, header, device, alreadyUsed, latest] = await Promise.all([
      meta.get(SESSION),
      meta.get(scope.key),
      meta.get(DEVICE),
      local.get(key),
      tx.objectStore("manifest").get(entryKey(scope, attempt.registrationId)),
    ]);
    if (
      !isCurrent(session?.kind === "session" ? session : undefined, scope) ||
      header?.kind !== "manifest" ||
      header.expiresAt <= Date.now()
    ) {
      await tx.done;
      throw new ScannerAccessChanged();
    }
    const remote = latest?.used.find((use) => use.dayId === attempt.eventDayId);
    if (alreadyUsed || remote || latest?.status === "cancelled") {
      await tx.done;
      return latest?.status === "cancelled"
        ? { outcome: "cancelled" as const }
        : { outcome: "already_used" as const, used: remote ?? alreadyUsed };
    }

    const deviceId = device?.kind === "device" ? device.id : crypto.randomUUID();
    const item: QueuedScan = {
      ...attempt,
      eventId,
      accountId: scope.accountId,
      scope: scope.key,
      deviceId,
      attempts: 0,
      state: { kind: "pending" },
    };
    await Promise.all([
      meta.put({ key: DEVICE, kind: "device", id: deviceId }),
      local.add({
        key,
        scope: scope.key,
        clientUuid: attempt.clientUuid,
        registrationId: attempt.registrationId,
        dayId: attempt.eventDayId,
        at: attempt.scannedAt,
        method: attempt.method,
      }),
      tx.objectStore("queue").add(item),
      tx.done,
    ]);
    return { outcome: "queued" as const };
  });
}

export function applyManifest(
  scope: DeviceScope,
  page: ManifestPage,
  completedCursor: string | null,
  results: readonly SyncItem[] = [],
) {
  return withDb(async (db) => {
    const tx = db.transaction(["meta", "manifest", "checkins_local", "queue"], "readwrite");
    const meta = tx.objectStore("meta");
    const manifest = tx.objectStore("manifest");
    const local = tx.objectStore("checkins_local");
    const queue = tx.objectStore("queue");
    const [session, previous] = await Promise.all([meta.get(SESSION), meta.get(scope.key)]);
    if (
      page.accountId !== scope.accountId ||
      !isCurrent(session?.kind === "session" ? session : undefined, scope)
    ) {
      await tx.done;
      throw new ScannerAccessChanged();
    }
    if (previous?.kind === "manifest" && previous.lastSync && previous.lastSync > page.cursor) {
      await tx.done;
      return;
    }
    for (const registration of page.registrations) {
      await manifest.put({
        ...registration,
        key: entryKey(scope, registration.id),
        scope: scope.key,
      });
    }
    for (const result of results) {
      const item = await queue.get(result.clientUuid);
      if (!item || item.scope !== scope.key || result.outcome === "retry") continue;
      const key = usedKey(scope, item.registrationId, item.eventDayId);
      const used = await local.get(key);
      if (used?.clientUuid === result.clientUuid) await local.delete(key);
      if (result.outcome === "rejected")
        await queue.put({ ...item, state: { kind: "rejected", code: result.code } });
      else await queue.delete(result.clientUuid);
    }
    const old = previous?.kind === "manifest" ? previous : null;
    const finalCursor =
      completedCursor && (!old?.cursor || completedCursor > old.cursor)
        ? completedCursor
        : (old?.cursor ?? null);
    const state: ScannerManifest = {
      accountId: page.accountId,
      eventId: page.eventId,
      canDiscard: page.canDiscard,
      timeZone: page.timeZone,
      expiresAt: page.expiresAt,
      days: page.days,
      publicKeys: page.publicKeys,
      key: scope.key,
      kind: "manifest",
      cursor: finalCursor,
      lastSync: finalCursor,
      count: await manifest.index("scope").count(scope.key),
    };
    await Promise.all([meta.put(state), tx.done]);
  });
}

export function attemptBatch(scope: DeviceScope, attempts: readonly QueuedScan[]) {
  return withDb(async (db) => {
    const tx = db.transaction(["queue"], "readwrite");
    const store = tx.objectStore("queue");
    for (const { clientUuid } of attempts) {
      const latest = await store.get(clientUuid);
      if (latest?.scope === scope.key && latest.state.kind === "pending")
        await store.put({ ...latest, attempts: latest.attempts + 1 });
    }
    await tx.done;
  });
}

export function searchManifest(scope: DeviceScope, query: string, limit: number) {
  return withDb(async (db) => {
    const tx = db.transaction(["meta", "manifest"]);
    const [session, meta] = await Promise.all([
      tx.objectStore("meta").get(SESSION),
      tx.objectStore("meta").get(scope.key),
    ]);
    if (
      !isCurrent(session?.kind === "session" ? session : undefined, scope) ||
      meta?.kind !== "manifest" ||
      meta.expiresAt <= Date.now()
    )
      return [];
    const matches: ManifestEntry[] = [];
    let cursor = await tx.objectStore("manifest").index("scope").openCursor(scope.key);
    while (cursor && matches.length < limit) {
      if (cursor.value.name.toLocaleLowerCase().includes(query)) matches.push(cursor.value);
      cursor = await cursor.continue();
    }
    await tx.done;
    return matches;
  });
}
