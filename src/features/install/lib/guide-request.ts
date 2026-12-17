import type { InstallTrigger } from "@/lib/pwa/install-events";

/**
 * The open install guide, shared by every install button on the page: the menu link,
 * the calendar and scanner banners and the registration offer all open the one dialog
 * that the root layout hosts.
 */
export type GuideRequest = { trigger: InstallTrigger; onClose?: () => void };

let current: GuideRequest | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function openInstallGuide(request: GuideRequest) {
  current = request;
  notify();
}

export function closeInstallGuide() {
  const closing = current;
  current = null;
  notify();
  closing?.onClose?.();
}

export function subscribeToGuide(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function currentGuide() {
  return current;
}
