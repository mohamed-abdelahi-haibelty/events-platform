"use client";

import { useLocale } from "next-intl";

import type { Locale } from "@/lib/config";
import { useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/forms/form-alert";

import { signOut as signOutBrowser } from "../lib/sign-out";

const subscribe = () => () => {};

export function SignOutButtons({ labels }: { labels: { one: string; all: string } }) {
  const locale = useLocale() as Locale;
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
      setError(await signOutBrowser(locale, everywhere));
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
