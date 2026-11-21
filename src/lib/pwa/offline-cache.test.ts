import { afterEach, expect, it, vi } from "vitest";

const { postToWorker, clearOfflineData } = vi.hoisted(() => ({
  postToWorker: vi.fn(),
  clearOfflineData: vi.fn(),
}));
vi.mock("./worker-channel", () => ({ postToWorker }));
vi.mock("./idb", () => ({ clearOfflineData }));
import {
  cacheForOffline,
  clearUserOfflineData,
  removeFromOffline,
  resetScannerSession,
} from "./offline-cache";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  postToWorker.mockReset();
  clearOfflineData.mockReset();
});

it("asks the worker to save or remove at most 20 addresses and reports the count", async () => {
  postToWorker.mockResolvedValueOnce({ type: "CACHE_URLS", cached: 2 });
  const urls = Array.from({ length: 25 }, (_, i) => `/fr/cards/${i}`);
  expect(await cacheForOffline(urls)).toBe(2);
  expect(postToWorker).toHaveBeenCalledWith({ type: "CACHE_URLS", urls: urls.slice(0, 20) });
  postToWorker.mockResolvedValueOnce(null);
  expect(await removeFromOffline(["/fr/cards/1"])).toBe(0);
  expect(await cacheForOffline([])).toBe(0);
});

it("deletes the user cache, tells the worker and clears private device data on sign-out", async () => {
  const deleteCache = vi.fn(() => Promise.resolve(true));
  vi.stubGlobal("caches", { delete: deleteCache });
  vi.stubGlobal("indexedDB", {});
  postToWorker.mockResolvedValue({ type: "CLEAR_USER_DATA", cleared: true });
  clearOfflineData.mockResolvedValue(undefined);
  await clearUserOfflineData();
  expect(deleteCache).toHaveBeenCalledWith("hec-user-v1");
  expect(postToWorker).toHaveBeenCalledWith({ type: "CLEAR_USER_DATA" }, 3000);
  expect(clearOfflineData).toHaveBeenCalled();
});

it("never holds sign-out when another tab keeps the database open", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("caches", { delete: () => Promise.resolve(true) });
  vi.stubGlobal("indexedDB", {});
  postToWorker.mockResolvedValue(null);
  clearOfflineData.mockReturnValue(new Promise(() => undefined));
  const done = vi.fn();
  void clearUserOfflineData().then(done);
  await vi.advanceTimersByTimeAsync(3000);
  expect(done).toHaveBeenCalled();
});

it("clears a previous scanner identity on successful sign-in without touching saved cards", async () => {
  vi.stubGlobal("indexedDB", {});
  clearOfflineData.mockResolvedValue(undefined);
  await resetScannerSession();
  expect(clearOfflineData).toHaveBeenCalledWith({ includeCards: false });
  expect(postToWorker).not.toHaveBeenCalled();
});
