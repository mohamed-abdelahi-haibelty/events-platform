import { vi } from "vitest";

/** Freeze Date only, leaving I/O timers available; call the returned cleanup. */
export function useFixedClock(now: Date = new Date("2026-01-01T00:00:00.000Z")) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  return () => vi.useRealTimers();
}
