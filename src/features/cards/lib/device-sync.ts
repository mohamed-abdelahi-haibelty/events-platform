import type { OfflineCard } from "@/lib/pwa/idb";

/** A card as the account lists it (ISO instants, so it crosses to the browser as is). */
export type SyncedCard = Omit<OfflineCard, "savedAt"> & { endsAt: string };

export type CardSyncPlan = {
  /** Device entries to write (the account's current list, saved dates kept). */
  keep: OfflineCard[];
  /** Card pages to save for offline use: upcoming confirmed cards not saved yet. */
  save: string[];
  /** Entries and saved pages to delete: cancelled cards and cards gone from the account. */
  remove: { cardToken: string; path: string }[];
};

/**
 * Reconciles the device with the account (the account wins while online). A cancelled
 * card disappears from the device; an upcoming card is downloaded once, then refreshed
 * whenever its page is viewed online.
 */
export function planCardSync(
  account: readonly SyncedCard[],
  device: readonly OfflineCard[],
  now: Date,
): CardSyncPlan {
  const onDevice = new Map(device.map((entry) => [entry.cardToken, entry]));
  const listed = new Set(account.map((entry) => entry.cardToken));
  const plan: CardSyncPlan = { keep: [], save: [], remove: [] };
  for (const { endsAt, ...entry } of account) {
    const existing = onDevice.get(entry.cardToken);
    if (entry.status === "cancelled") {
      if (existing) plan.remove.push({ cardToken: entry.cardToken, path: existing.path });
      continue;
    }
    const savedAt = existing?.savedAt ?? null;
    plan.keep.push({ ...entry, savedAt });
    if (!savedAt && new Date(endsAt).getTime() >= now.getTime()) plan.save.push(entry.path);
  }
  for (const entry of device)
    if (!listed.has(entry.cardToken))
      plan.remove.push({ cardToken: entry.cardToken, path: entry.path });
  return plan;
}
