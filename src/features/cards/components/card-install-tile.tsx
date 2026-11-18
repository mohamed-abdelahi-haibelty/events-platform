"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Logo } from "@/components/logo";
import { APP_NAME } from "@/lib/config";
import { type BeforeInstallPromptEvent, onInstallPromptAvailable } from "@/lib/pwa/install-prompt";
import { isStandalone } from "@/lib/pwa/platform";

/**
 * "Install the app to find all your cards, even offline" on the card opened by its link.
 * Shown only where the browser offers installation (its captured prompt) and the app is
 * not already installed.
 */
export function CardInstallTile() {
  const t = useTranslations("cardPage.install");
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (isStandalone()) return;
    return onInstallPromptAvailable(setPrompt);
  }, []);

  if (!prompt) return null;
  return (
    <div
      className="flex items-center gap-3 rounded-lg bg-primary p-4 text-primary-foreground print:hidden"
      data-testid="card-install"
    >
      <span className="w-10 shrink-0" aria-hidden>
        <Logo size={40} label={APP_NAME} />
      </span>
      <p className="min-w-0 flex-1 text-small font-medium">{t("text")}</p>
      <button
        type="button"
        className="min-h-11 shrink-0 rounded-full bg-brand-lime px-4 text-small font-bold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-lime"
        onClick={() => {
          void prompt.prompt().catch(() => undefined);
          setPrompt(null);
        }}
      >
        {t("action")}
      </button>
    </div>
  );
}
