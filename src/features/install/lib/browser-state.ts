const namespace = "hec-install-v1:";
const pageMemory = new Map<string, string>();

type StorageScope = "sessionStorage" | "localStorage";

function read(scope: StorageScope, key: string) {
  try {
    return window[scope].getItem(namespace + key) ?? pageMemory.get(key) ?? null;
  } catch {
    return pageMemory.get(key) ?? null;
  }
}

function write(scope: StorageScope, key: string, value: string) {
  try {
    window[scope].setItem(namespace + key, value);
    pageMemory.delete(key);
  } catch {
    // Storage denial leaves this document's guard in place.
    pageMemory.set(key, value);
  }
}

function time(key: string): number | null {
  const value = read("localStorage", key);
  return value !== null && /^\d+$/.test(value) ? Number(value) : null;
}

export function countInstallVisit() {
  const count =
    read("localStorage", "visited") === "2" ? 2 : read("localStorage", "visited") ? 1 : 0;
  if (read("sessionStorage", "visit")) return count;
  const next = Math.min(count + 1, 2);
  write("sessionStorage", "visit", "1");
  write("localStorage", "visited", String(next));
  return next;
}

export function readOfferHistory() {
  return {
    visits: countInstallVisit(),
    offeredThisSession: read("sessionStorage", "offered") !== null,
    lastDismissedAt: time("dismissed"),
    installedAt: time("installed"),
  };
}

export function markOfferShown() {
  write("sessionStorage", "offered", "1");
}

export function markOfferDismissed() {
  write("localStorage", "dismissed", String(Date.now()));
}

export function markStandaloneLaunch() {
  if (read("sessionStorage", "standalone-launch")) return false;
  write("sessionStorage", "standalone-launch", "1");
  return true;
}

export function markOfflineTipShown() {
  if (read("localStorage", "offline-tip")) return false;
  write("localStorage", "offline-tip", "1");
  return true;
}

export function markInstalled() {
  if (time("installed") !== null) return false;
  write("localStorage", "installed", String(Date.now()));
  return true;
}
