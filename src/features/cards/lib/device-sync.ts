import type { OfflineCard } from "@/lib/pwa/idb";

/** A card as the account lists it (ISO instants, so it crosses to the browser as is). */
export type SyncedCard = Omit<
  OfflineCard,
  "savedAt" | "savedCheckedInAt" | "savedDesignRevision"
> & { endsAt: string };

export type CardSyncPlan = {
  /** Device entries to write (the account's current list, saved dates kept). */
  keep: OfflineCard[];
  /** Card pages to save or refresh after an attendance change. */
  save: string[];
  /** Entries and saved pages to delete: cancelled cards and cards gone from the account. */
  remove: { cardToken: string; path: string }[];
};

/**
 * Reconciles the device with the account (the account wins while online). A cancelled
 * card disappears from the device; a page is refreshed on an online view or when
 * the account sees a different stamp timestamp from the saved copy.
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
    const savedCheckedInAt = existing?.savedCheckedInAt ?? null;
    const checkedInAt = entry.checkedInAt ?? null;
    const savedDesignRevision = existing?.savedDesignRevision ?? null;
    const designRevision = entry.designRevision ?? null;
    plan.keep.push({
      ...entry,
      savedAt,
      savedCheckedInAt,
      ...(entry.designRevision !== undefined || existing?.savedDesignRevision !== undefined
        ? { savedDesignRevision }
        : {}),
    });
    const needsSave = savedAt
      ? savedCheckedInAt !== checkedInAt || savedDesignRevision !== designRevision
      : checkedInAt !== null || new Date(endsAt).getTime() >= now.getTime();
    if (needsSave) plan.save.push(entry.path);
  }
  for (const entry of device)
    if (!listed.has(entry.cardToken))
      plan.remove.push({ cardToken: entry.cardToken, path: entry.path });
  return plan;
}
