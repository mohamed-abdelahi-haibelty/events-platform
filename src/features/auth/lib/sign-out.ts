import { signOutAction } from "@/lib/auth/session-actions";
import { currentPushSubscription } from "@/lib/pwa/push-client";
import type { Locale } from "@/lib/config";
import { getPathname } from "@/lib/i18n/navigation";

/**
 * Signs this browser out (or every device), forgets this browser's push subscription and
 * the account's offline data, then opens the sign-in page. Returns the error message when
 * the server refused; the page stays as it is then.
 */
export async function signOut(locale: Locale, everywhere: boolean): Promise<string | undefined> {
  // This browser's push subscription belongs to the account: forgotten with it.
  const subscription = await currentPushSubscription();
  const result = await signOutAction(
    { everywhere, ...(subscription ? { pushEndpoint: subscription.endpoint } : {}) },
    locale,
  );
  if (!result.ok) return result.error.message;
  await subscription?.unsubscribe().catch(() => false);
  // Saved cards and offline data belong to this account: remove them from the device.
  const { clearUserOfflineData } = await import("@/lib/pwa/offline-cache");
  await clearUserOfflineData();
  window.location.replace(getPathname({ locale, href: "/sign-in" }));
  return undefined;
}
