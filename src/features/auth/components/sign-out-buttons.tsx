"use client";

import { useLocale } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/forms/form-alert";
import { signOutAction } from "@/lib/auth/session-actions";
import { getPathname } from "@/lib/i18n/navigation";

export function SignOutButtons({ labels }: { labels: { one: string; all: string } }) {
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  function signOut(everywhere: boolean) {
    startTransition(async () => {
      const result = await signOutAction({ everywhere }, locale);
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      window.location.replace(getPathname({ locale, href: "/sign-in" }));
    });
  }
  return (
    <div className="flex flex-col gap-3 rounded-md bg-card p-4">
      <FormAlert message={error} />
      <Button disabled={pending} onClick={() => signOut(false)}>
        {labels.one}
      </Button>
      <Button variant="secondary" disabled={pending} onClick={() => signOut(true)}>
        {labels.all}
      </Button>
    </div>
  );
}
