import type { CardColors } from "@/lib/cards/design";
import type { Locale } from "@/lib/config";
import { type DBSchema, type IDBPDatabase, openDB } from "idb";

import type { LocalUsed, ManifestEntry, OfflineScanMeta, QueuedScan } from "./scanner-types";

/**
 * The device database for offline features. Each feature declares its stores here
 * (the offline registration card, the offline scanner) and bumps `OFFLINE_DB_VERSION`;
 * missing stores are created on upgrade. Everything in it belongs to the signed-in
 * user. Sign-out removes private display data. Unsent scans remain scoped to their
 * original account and contain only the identifiers needed to retry.
 */
export const OFFLINE_DB_NAME = "hec-offline";
export const OFFLINE_DB_VERSION = 4;
export const SCANNER_DATA_CHANNEL = "hec-scanner-data";

export function notifyScannerDataChange() {
  if (typeof BroadcastChannel !== "function") return;
  const channel = new BroadcastChannel(SCANNER_DATA_CHANNEL);
  channel.postMessage(null);
  channel.close();
}

/** A registration card kept on the device ("My cards" without a network). */
export type OfflineCard = {
  cardToken: string;
  /** The card page address, as saved in the worker's user cache. */
  path: string;
  title: string;
  /** The title's language, for its font and direction. Older device entries omit it. */
  titleLocale?: Locale;
  /** ISO instants and the event's time zone, for display only. */
  startsAt: string;
  timeZone: string;
  status: "confirmed" | "cancelled";
  /** Only the current event day's timestamp. Older device entries may omit it. */
  checkedInAt?: string | null;
  /** When the card page was last saved for offline use; null until it is. */
  savedAt: string | null;
  /** Timestamp represented in the cached HTML, tracked separately for refresh retries. */
  savedCheckedInAt?: string | null;
  /** Version of the event's card design and the copy rendered in the saved page. */
  designRevision?: string | null;
  savedDesignRevision?: string | null;
  cardColors?: CardColors | null;
};

export interface OfflineSchema extends DBSchema {
  cards: { key: string; value: OfflineCard };
  card_stamps: { key: string; value: { key: string } };
  manifest: { key: string; value: ManifestEntry; indexes: { scope: string } };
  checkins_local: { key: string; value: LocalUsed; indexes: { scope: string } };
  queue: { key: string; value: QueuedScan; indexes: { scope: string; eventId: string } };
  meta: { key: string; value: OfflineScanMeta };
}

type StoreDefinition = { keyPath: string; indexes?: Record<string, string> };
export const OFFLINE_STORES: Record<string, StoreDefinition> = {
  cards: { keyPath: "cardToken" },
  card_stamps: { keyPath: "key" },
  manifest: { keyPath: "key", indexes: { scope: "scope" } },
  checkins_local: { keyPath: "key", indexes: { scope: "scope" } },
  queue: { keyPath: "clientUuid", indexes: { scope: "scope", eventId: "eventId" } },
  meta: { keyPath: "key" },
};

export function openOfflineDb(): Promise<IDBPDatabase<OfflineSchema>> {
  return openDB<OfflineSchema>(OFFLINE_DB_NAME, OFFLINE_DB_VERSION, {
    upgrade(database) {
      const db = database as unknown as IDBDatabase;
      for (const [name, definition] of Object.entries(OFFLINE_STORES)) {
        if (db.objectStoreNames.contains(name)) continue;
        const store = db.createObjectStore(name, { keyPath: definition.keyPath });
        for (const [index, keyPath] of Object.entries(definition.indexes ?? {}))
          store.createIndex(index, keyPath);
      }
    },
  });
}

/** Erases private data without deleting the unsent scan queue. */
export async function clearOfflineData({ includeCards = true } = {}): Promise<void> {
  const db = await openOfflineDb();
  try {
    const tx = db.transaction(
      ["cards", "card_stamps", "manifest", "checkins_local", "meta"],
      "readwrite",
    );
    await Promise.all([
      ...(includeCards
        ? [tx.objectStore("cards").clear(), tx.objectStore("card_stamps").clear()]
        : []),
      tx.objectStore("manifest").clear(),
      tx.objectStore("checkins_local").clear(),
      tx.objectStore("meta").clear(),
      tx.objectStore("meta").put({
        key: "scanner-session",
        kind: "session",
        accountId: null,
        generation: crypto.randomUUID(),
      }),
      tx.done,
    ]);
    notifyScannerDataChange();
  } finally {
    db.close();
  }
}
