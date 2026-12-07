"use client";

import { LogOutIcon } from "lucide-react";
import { useLocale } from "next-intl";

import type { Locale } from "@/lib/config";
import { useState, useTransition } from "react";

/**
 * "Se déconnecter" in an account menu. The sign-out code loads on the click, so the
 * pages that only show the menu do not ship it.
 */
export function SignOutMenuItem({ label, className }: { label: string; className: string }) {
  const locale = useLocale() as Locale;
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <>
      <button
        type="button"
        disabled={pending}
        aria-busy={pending || undefined}
        className={className}
        onClick={() =>
          startTransition(async () => {
            const { signOut } = await import("@/features/auth/lib/sign-out");
            setError(await signOut(locale, false));
          })
        }
      >
        <LogOutIcon aria-hidden className="rtl:-scale-x-100" />
        {label}
      </button>
      {error ? (
        <p role="alert" className="px-3 pb-2 text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </>
  );
}
