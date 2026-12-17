"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import type { TurnstileAction } from "@/lib/auth/turnstile";
import type { Locale } from "@/lib/config";

type TurnstileAPI = {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      language: string;
      size: string;
      appearance: Appearance;
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ): string;
  remove(id: string): void;
};
type Appearance = "always" | "interaction-only";

declare global {
  interface Window {
    turnstile?: TurnstileAPI;
  }
}

/**
 * Cloudflare Turnstile widget; the server checks the token against the same `action`.
 * `interaction-only` keeps the widget hidden unless Cloudflare needs the person to act,
 * so the form owns the waiting state; `onError` reports a challenge or script failure.
 */
export function Turnstile({
  siteKey,
  locale,
  action,
  onToken,
  onError,
  appearance = "always",
}: {
  siteKey: string;
  locale: Locale;
  action: TurnstileAction;
  onToken: (token: string) => void;
  onError?: () => void;
  appearance?: Appearance;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!ready || !container.current || !window.turnstile) return;
    const api = window.turnstile;
    const id = api.render(container.current, {
      sitekey: siteKey,
      language: locale,
      action,
      size: "flexible",
      appearance,
      callback: onToken,
      "expired-callback": () => onToken(""),
      "error-callback": () => {
        onToken("");
        onError?.();
      },
    });
    return () => api.remove(id);
  }, [ready, siteKey, locale, action, onToken, onError, appearance]);
  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setReady(true)}
        {...(onError ? { onError } : {})}
      />
      <div ref={container} className={appearance === "always" ? "min-h-16" : "empty:hidden"} />
    </>
  );
}
