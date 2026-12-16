import type { AdminQueueCount, AdminQueueKey } from "./queues";

type QueuePath = NonNullable<AdminQueueCount["path"]>;

export type PendingQueue = Pick<AdminQueueCount, "key" | "path" | "count">;

// The follow-up and due-soon reminders are subsets of support and data requests.
const REMINDERS: ReadonlySet<AdminQueueKey> = new Set(["followUps", "dataRequestsDue"]);

/**
 * The work waiting for an administrator, each item counted once: the total (account
 * menu, top bar) and the count per console page (the sidebar's pills).
 */
export function countPending(queues: readonly PendingQueue[]) {
  const byPath: Partial<Record<QueuePath, number>> = {};
  // Pages where personal-data requests are due within the reminder window or late.
  const urgent: Partial<Record<QueuePath, number>> = {};
  let total = 0;
  for (const queue of queues) {
    if (queue.key === "dataRequestsDue" && queue.path && queue.count > 0)
      urgent[queue.path] = queue.count;
    if (REMINDERS.has(queue.key)) continue;
    total += queue.count;
    if (queue.path) byPath[queue.path] = (byPath[queue.path] ?? 0) + queue.count;
  }
  return { total, byPath, urgent };
}
