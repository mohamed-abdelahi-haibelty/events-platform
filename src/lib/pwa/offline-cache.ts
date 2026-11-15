import { clearOfflineData } from "./idb";
import { CACHE_NAMES, MAX_OFFLINE_URLS } from "./protocol";
import { postToWorker } from "./worker-channel";

/**
 * Saves same-origin pages (and their images) for offline use, in the user cache the
 * worker serves when a signed-in page cannot be reached. Returns how many were saved;
 * 0 without a worker. At most `MAX_OFFLINE_URLS` per call.
 */
export async function cacheForOffline(urls: string[]): Promise<number> {
  if (urls.length === 0) return 0;
  const reply = await postToWorker({ type: "CACHE_URLS", urls: urls.slice(0, MAX_OFFLINE_URLS) });
  return reply?.cached ?? 0;
}

export async function removeFromOffline(urls: string[]): Promise<number> {
  if (urls.length === 0) return 0;
  const reply = await postToWorker({
    type: "REMOVE_URLS",
    urls: urls.slice(0, MAX_OFFLINE_URLS),
  });
  return reply?.removed ?? 0;
}

/**
 * The sign-out hook: deletes everything saved for the signed-in user on this device,
 * the user cache and the offline database. Works without a worker (the page deletes
 * the cache itself) and never blocks sign-out on a failure.
 */
export async function clearUserOfflineData(timeoutMs = 3_000): Promise<void> {
  const cleared = Promise.allSettled([
    "caches" in globalThis ? caches.delete(CACHE_NAMES.user) : Promise.resolve(false),
    postToWorker({ type: "CLEAR_USER_DATA" }, timeoutMs),
    "indexedDB" in globalThis ? clearOfflineData() : Promise.resolve(),
  ]);
  // A database held open by another tab waits for it; sign-out does not.
  await Promise.race([cleared, new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
}
