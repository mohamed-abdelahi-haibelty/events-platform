import { type DBSchema, deleteDB, type IDBPDatabase, openDB } from "idb";

/**
 * The device database for offline features. Each feature declares its stores here
 * (the offline registration card, the offline scanner) and bumps `OFFLINE_DB_VERSION`;
 * missing stores are created on upgrade. Everything in it belongs to the signed-in
 * user and is deleted on sign-out (`clearOfflineData`).
 */
export const OFFLINE_DB_NAME = "hec-offline";
export const OFFLINE_DB_VERSION = 1;

export type OfflineSchema = DBSchema;

type StoreDefinition = { keyPath: string; indexes?: Record<string, string> };
export const OFFLINE_STORES: Record<string, StoreDefinition> = {};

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

/** Deletes the whole database (waits while another tab still has it open). */
export function clearOfflineData(): Promise<void> {
  return deleteDB(OFFLINE_DB_NAME);
}
