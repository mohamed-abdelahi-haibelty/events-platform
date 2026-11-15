import { expect, it } from "vitest";

import { CACHE_NAMES, CURRENT_RUNTIME_CACHES, isOwnCache, parseWorkerRequest } from "./protocol";

it("accepts only well-formed worker messages, with a bounded list of addresses", () => {
  expect(parseWorkerRequest({ type: "SKIP_WAITING" })).toEqual({ type: "SKIP_WAITING" });
  expect(parseWorkerRequest({ type: "CACHE_URLS", urls: ["/fr/inscriptions"] })).toEqual({
    type: "CACHE_URLS",
    urls: ["/fr/inscriptions"],
  });
  expect(parseWorkerRequest({ type: "CACHE_URLS", urls: [] })).toBeNull();
  expect(parseWorkerRequest({ type: "CACHE_URLS", urls: Array(21).fill("/fr") })).toBeNull();
  expect(parseWorkerRequest({ type: "REMOVE_URLS", urls: [42] })).toBeNull();
  expect(parseWorkerRequest({ type: "DELETE_EVERYTHING" })).toBeNull();
  expect(parseWorkerRequest("SKIP_WAITING")).toBeNull();
  expect(parseWorkerRequest(null)).toBeNull();
});

it("versions every runtime cache and recognises the app's own caches", () => {
  for (const name of CURRENT_RUNTIME_CACHES) {
    expect(name).toMatch(/^hec-[a-z]+-v\d+$/);
    expect(isOwnCache(name)).toBe(true);
  }
  expect(isOwnCache(`${CACHE_NAMES.precacheId}-precache-v2-https://e.example/`)).toBe(true);
  expect(isOwnCache("other-app-cache")).toBe(false);
});
