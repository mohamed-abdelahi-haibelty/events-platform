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
 * The sign-out hook removes the signed-in user’s saved content and clears private
 * display data. Works without a worker (the page deletes
 * the cache itself) and never blocks sign-out on a failure.
 */
export async function clearUserOfflineData(timeoutMs = 3_000): Promise<void> {
  const cleared = Promise.allSettled([
    "caches" in globalThis ? caches.delete(CACHE_NAMES.user) : Promise.resolve(false),
    postToWorker({ type: "CLEAR_USER_DATA" }, timeoutMs),
    "indexedDB" in globalThis ? clearOfflineData() : Promise.resolve(),
  ]);
  // Sign-out remains available if device storage or the worker stalls.
  await Promise.race([cleared, new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
}

/** A new session must not inherit the previous scanner identity on a shared device. */
export async function resetScannerSession(timeoutMs = 3_000): Promise<void> {
  if (!("indexedDB" in globalThis)) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      clearOfflineData({ includeCards: false }).catch(() => undefined),
      new Promise((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
