/** Chromium's install prompt event (not in the DOM typings). */
export type BeforeInstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let captured: BeforeInstallPromptEvent | null = null;
const listeners = new Set<(event: BeforeInstallPromptEvent) => void>();

/**
 * Keeps Chromium's install prompt for our own install sheet instead of the browser's
 * banner (the app never prompts on first paint). Started early, on hydration, because
 * the event may fire before any install UI exists. Returns a cleanup.
 */
export function captureInstallPrompt(): () => void {
  const onPrompt = (event: Event) => {
    event.preventDefault();
    captured = event as BeforeInstallPromptEvent;
    for (const listener of listeners) listener(captured);
  };
  const onInstalled = () => {
    captured = null;
  };
  window.addEventListener("beforeinstallprompt", onPrompt);
  window.addEventListener("appinstalled", onInstalled);
  return () => {
    window.removeEventListener("beforeinstallprompt", onPrompt);
    window.removeEventListener("appinstalled", onInstalled);
  };
}

/**
 * Calls back with the captured prompt now if it already fired, and whenever it fires
 * again. A prompt can be shown once: after `prompt()`, wait for the next event.
 */
export function onInstallPromptAvailable(
  callback: (event: BeforeInstallPromptEvent) => void,
): () => void {
  if (captured) callback(captured);
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

export function hasInstallPrompt(): boolean {
  return captured !== null;
}

/** Claim the browser prompt synchronously from the install button's click handler. */
export function takeInstallPrompt(): BeforeInstallPromptEvent | null {
  const prompt = captured;
  captured = null;
  return prompt;
}
