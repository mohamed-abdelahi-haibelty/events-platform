// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const visitKey = "hec-install-v1:visited";
const dismissalKey = "hec-install-v1:dismissed";

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  vi.resetModules();
});

afterEach(() => {
  vi.restoreAllMocks();
});

it("counts separate sessions, with a ceiling of two visits", async () => {
  const { countInstallVisit } = await import("./browser-state");
  expect(countInstallVisit()).toBe(1);
  expect(countInstallVisit()).toBe(1);
  expect(localStorage.getItem(visitKey)).toBe("1");
  sessionStorage.clear();
  expect(countInstallVisit()).toBe(2);
  sessionStorage.clear();
  expect(countInstallVisit()).toBe(2);
});

it("shares a dismissal across sessions and keeps offer history per session", async () => {
  const state = await import("./browser-state");
  vi.spyOn(Date, "now").mockReturnValue(10_000);
  localStorage.setItem(dismissalKey, "corrupt");
  expect(state.readOfferHistory()).toEqual({
    visits: 1,
    offeredThisSession: false,
    lastDismissedAt: null,
    installedAt: null,
  });
  state.markOfferShown();
  state.markOfferDismissed();
  expect(state.readOfferHistory()).toMatchObject({
    offeredThisSession: true,
    lastDismissedAt: 10_000,
  });
  sessionStorage.clear();
  expect(state.readOfferHistory()).toEqual({
    visits: 2,
    offeredThisSession: false,
    lastDismissedAt: 10_000,
    installedAt: null,
  });
});

it("remembers installation and the offline tip across sessions while counting each standalone launch once", async () => {
  const state = await import("./browser-state");
  vi.spyOn(Date, "now").mockReturnValue(10_000);
  expect(state.markInstalled()).toBe(true);
  expect(state.markOfflineTipShown()).toBe(true);
  expect(state.markStandaloneLaunch()).toBe(true);
  expect(state.markStandaloneLaunch()).toBe(false);
  sessionStorage.clear();
  expect(state.markStandaloneLaunch()).toBe(true);
  expect(state.markInstalled()).toBe(false);
  expect(state.markOfflineTipShown()).toBe(false);
  expect(state.readOfferHistory().installedAt).toBe(10_000);
});

it("uses the document guard when both browser stores are blocked", async () => {
  vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
    throw new DOMException("Disabled", "SecurityError");
  });
  vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
    throw new DOMException("Disabled", "SecurityError");
  });
  const state = await import("./browser-state");
  expect(state.countInstallVisit()).toBe(1);
  state.markOfferShown();
  expect(state.readOfferHistory()).toMatchObject({
    visits: 1,
    offeredThisSession: true,
    lastDismissedAt: null,
  });
  state.markOfferDismissed();
  expect(state.readOfferHistory().lastDismissedAt).toEqual(expect.any(Number));
});
