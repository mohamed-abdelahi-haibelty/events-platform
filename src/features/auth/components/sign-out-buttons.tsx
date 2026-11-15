"use client";

import { useLocale } from "next-intl";
import { useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/forms/form-alert";
import { signOutAction } from "@/lib/auth/session-actions";
import { getPathname } from "@/lib/i18n/navigation";

const subscribe = () => () => {};

export function SignOutButtons({ labels }: { labels: { one: string; all: string } }) {
  const locale = useLocale();
  // Streamed HTML can arrive before handlers; never accept an inert click.
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  function signOut(everywhere: boolean) {
    startTransition(async () => {
      const result = await signOutAction({ everywhere }, locale);
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      // Saved cards and offline data belong to this account: remove them from the device.
      const { clearUserOfflineData } = await import("@/lib/pwa/offline-cache");
      await clearUserOfflineData();
      window.location.replace(getPathname({ locale, href: "/sign-in" }));
    });
  }
  return (
    <div className="flex flex-col gap-3 rounded-md bg-card p-4">
      <FormAlert message={error} />
      <Button disabled={!hydrated || pending} onClick={() => signOut(false)}>
        {labels.one}
      </Button>
      <Button variant="secondary" disabled={!hydrated || pending} onClick={() => signOut(true)}>
        {labels.all}
      </Button>
    </div>
  );
}
