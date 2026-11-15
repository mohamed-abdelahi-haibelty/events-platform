/**
 * Work that a reload would lose (a scan in progress, a form being submitted) holds
 * the page: the "new version" refresh waits until every hold is released.
 */
const holds = new Set<symbol>();
const waiting = new Set<() => void>();

/** Blocks reloads until the returned release function is called (idempotent). */
export function holdReload(): () => void {
  const hold = Symbol("reload hold");
  holds.add(hold);
  return () => {
    if (!holds.delete(hold) || holds.size > 0) return;
    for (const callback of [...waiting]) {
      waiting.delete(callback);
      callback();
    }
  };
}

export function canReloadNow(): boolean {
  return holds.size === 0;
}

/** Runs the callback now, or once the last hold is released. */
export function whenReloadAllowed(callback: () => void): void {
  if (canReloadNow()) callback();
  else waiting.add(callback);
}
