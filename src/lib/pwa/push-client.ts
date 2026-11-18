import { detectPushSupport, type PushSupport } from "../push/prompt";

/**
 * Web push in the page. Everything here runs after a person's tap: nothing asks for
 * permission on load. Loaded on demand (dynamic import) by the notification screens.
 */
export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  return detectPushSupport({
    hasServiceWorker: "serviceWorker" in navigator,
    hasPushManager: "PushManager" in window,
    hasNotification: "Notification" in window,
    appleStandalone: (navigator as Navigator & { standalone?: boolean }).standalone,
  });
}

export function pushPermission(): NotificationPermission {
  return "Notification" in window ? Notification.permission : "default";
}

async function readyRegistration(timeoutMs = 10_000) {
  if (!("serviceWorker" in navigator)) return null;
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
  ]);
}

/** This browser's current subscription, if any (never prompts). */
export async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== "supported") return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription().catch(() => null)) ?? null;
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export type SubscribeOutcome =
  | { status: "subscribed"; subscription: PushSubscriptionJSON }
  | { status: "denied" }
  | { status: "dismissed" }
  | { status: "failed" };

/**
 * Asks the browser (only ever called from our sheet's "Activer"), then subscribes this
 * device with the environment's public key.
 */
export async function subscribeThisDevice(publicKey: string): Promise<SubscribeOutcome> {
  try {
    const permission = await Notification.requestPermission();
    if (permission === "denied") return { status: "denied" };
    if (permission !== "granted") return { status: "dismissed" };
    const registration = await readyRegistration();
    if (!registration) return { status: "failed" };
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(publicKey),
    });
    return { status: "subscribed", subscription: subscription.toJSON() };
  } catch {
    return { status: "failed" };
  }
}
