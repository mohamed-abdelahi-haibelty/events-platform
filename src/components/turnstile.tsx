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
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ): string;
  remove(id: string): void;
};
declare global {
  interface Window {
    turnstile?: TurnstileAPI;
  }
}

/** Cloudflare Turnstile widget; the server checks the token against the same `action`. */
export function Turnstile({
  siteKey,
  locale,
  action,
  onToken,
}: {
  siteKey: string;
  locale: Locale;
  action: TurnstileAction;
  onToken: (token: string) => void;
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
      callback: onToken,
      "expired-callback": () => onToken(""),
      "error-callback": () => onToken(""),
    });
    return () => api.remove(id);
  }, [ready, siteKey, locale, action, onToken]);
  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setReady(true)}
      />
      <div ref={container} className="min-h-16" />
    </>
  );
}
