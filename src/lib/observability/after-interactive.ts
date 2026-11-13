/** Run once after hydration and the browser load event, on first interaction or idle. */
export function afterInteractive(callback: () => void): () => void {
  let idle: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let done = false;
  const events = ["pointerdown", "keydown", "touchstart"] as const;
  const cleanup = () => {
    events.forEach((event) => window.removeEventListener(event, run));
    window.removeEventListener("load", schedule);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    clearTimeout(timer);
  };
  const run = () => {
    if (done) return;
    done = true;
    cleanup();
    callback();
  };
  const schedule = () => {
    events.forEach((event) => window.addEventListener(event, run, { once: true, passive: true }));
    if ("requestIdleCallback" in window) idle = window.requestIdleCallback(run, { timeout: 5000 });
    else timer = setTimeout(run, 1500);
  };
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
  return () => {
    done = true;
    cleanup();
  };
}
