import type { WorkerReply, WorkerRequest } from "./protocol";

type ReplyOf<T extends WorkerRequest["type"]> = Extract<WorkerReply, { type: T }>;

/**
 * Sends one message to the active service worker and waits for its answer on a
 * private channel. Resolves `null` when there is no worker, it does not answer in
 * time, or the message has no reply (`SKIP_WAITING`).
 */
export async function postToWorker<T extends WorkerRequest>(
  message: T,
  timeoutMs = 10_000,
): Promise<ReplyOf<T["type"]> | null> {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  const worker = registration?.active;
  if (!worker) return null;
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      resolve(null);
    }, timeoutMs);
    channel.port1.onmessage = (event: MessageEvent<ReplyOf<T["type"]> | null>) => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(event.data);
    };
    worker.postMessage(message, [channel.port2]);
  });
}
