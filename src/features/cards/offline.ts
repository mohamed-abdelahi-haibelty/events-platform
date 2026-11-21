import { type OfflineCard, openOfflineDb } from "@/lib/pwa/idb";
import { cacheForOffline, removeFromOffline } from "@/lib/pwa/offline-cache";

import { planCardSync, type SyncedCard } from "./lib/device-sync";

/**
 * The offline registration card on the device (browser only): card pages in the
 * worker's user cache, the "My cards" list in IndexedDB. Both are deleted on sign-out
 * (`clearUserOfflineData`). Every function degrades to doing nothing when storage is
 * unavailable (private windows, no worker); it never throws.
 */

async function withCards<T>(
  run: (db: Awaited<ReturnType<typeof openOfflineDb>>) => Promise<T>,
): Promise<T | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    const db = await openOfflineDb();
    try {
      return await run(db);
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function readOfflineCards(): Promise<OfflineCard[]> {
  const cards = await withCards((db) => db.getAll("cards"));
  return (cards ?? []).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
}

/** The first tab to add the marker can play the stamp animation. */
export async function claimStampAnimation(key: string): Promise<boolean> {
  return (await withCards((db) => db.add("card_stamps", { key }))) !== null;
}

/**
 * Saves a viewed card page for offline use (plus `alsoSave`, e.g. the account list) and
 * records it on the device. Returns when it was saved, or the earlier date when this
 * view itself came from the device (offline), or null when nothing could be saved.
 */
export async function saveCardForOffline(
  card: Omit<OfflineCard, "savedAt" | "savedCheckedInAt" | "savedDesignRevision">,
  alsoSave: string[] = [],
): Promise<string | null> {
  const cached = await cacheForOffline([card.path]).catch(() => 0);
  if (alsoSave.length) void cacheForOffline(alsoSave).catch(() => 0);
  if (cached === 0)
    return (await withCards((db) => db.get("cards", card.cardToken)))?.savedAt ?? null;
  const savedAt = new Date().toISOString();
  await withCards((db) =>
    db.put("cards", {
      ...card,
      savedAt,
      savedCheckedInAt: card.checkedInAt ?? null,
      savedDesignRevision: card.designRevision ?? null,
    }),
  );
  return savedAt;
}

/** Removes a card from the device (cancelled registration). */
export async function forgetCard(cardToken: string, path: string): Promise<void> {
  await Promise.allSettled([
    removeFromOffline([path]),
    withCards((db) => db.delete("cards", cardToken)),
  ]);
}

/**
 * Brings the device in line with the account: keeps current cards, saves upcoming
 * ones not yet on the device, refreshes changed stamps and removes cancelled and
 * vanished cards. The account list
 * page itself is saved too, so it opens offline.
 */
export async function syncOwnCards(account: SyncedCard[], listPath: string): Promise<void> {
  const device = await readOfflineCards();
  const plan = planCardSync(account, device, new Date());
  const saved = new Set<string>();
  for (const path of plan.save)
    if ((await cacheForOffline([path]).catch(() => 0)) > 0) saved.add(path);
  if (plan.remove.length)
    await removeFromOffline(plan.remove.map((entry) => entry.path)).catch(() => 0);
  await cacheForOffline([listPath]).catch(() => 0);
  const now = new Date().toISOString();
  await withCards(async (db) => {
    const tx = db.transaction("cards", "readwrite");
    await Promise.all([
      ...plan.keep.map((entry) =>
        tx.store.put(
          saved.has(entry.path)
            ? {
                ...entry,
                savedAt: now,
                savedCheckedInAt: entry.checkedInAt ?? null,
                savedDesignRevision: entry.designRevision ?? null,
              }
            : entry,
        ),
      ),
      ...plan.remove.map((entry) => tx.store.delete(entry.cardToken)),
      tx.done,
    ]);
  });
}
