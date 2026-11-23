"use client";

import { DownloadIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import type { InstallVariant } from "@/lib/pwa/install-events";
import { getPlatform, isStandalone } from "@/lib/pwa/platform";
import { recordInstallEvent } from "../lib/analytics";
import { markOfferDismissed, markOfferShown, readOfferHistory } from "../lib/browser-state";
import { shouldOffer } from "../lib/prompt-state";
import { Link } from "@/lib/i18n/navigation";

export function InstallBanner({
  trigger,
  description,
  install,
  dismiss,
}: {
  trigger: "calendar" | "scanner";
  description: string;
  install: string;
  dismiss: string;
}) {
  const [offer, setOffer] = useState<InstallVariant | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const next = shouldOffer(
        { platform: getPlatform(), isStandalone: isStandalone(), trigger, ...readOfferHistory() },
        Date.now(),
      );
      if (next !== "none") {
        markOfferShown();
        setOffer(next);
        recordInstallEvent("install_offer_shown", { variant: next, trigger });
      }
    });
    const close = () => setOffer(null);
    window.addEventListener("appinstalled", close);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("appinstalled", close);
    };
  }, [trigger]);

  if (!offer) return null;
  return (
    <aside className="flex flex-wrap items-center gap-2 rounded-lg bg-brand-lime p-3 text-foreground">
      <p className="flex min-w-36 flex-1 items-center gap-2 text-sm font-semibold">
        <DownloadIcon aria-hidden className="size-5 shrink-0" />
        {description}
      </p>
      <Link
        href="/install"
        prefetch={false}
        className={buttonVariants({ variant: "secondary", size: "md" })}
      >
        {install}
      </Link>
      <Button
        variant="icon"
        aria-label={dismiss}
        onClick={() => {
          markOfferDismissed();
          recordInstallEvent("install_offer_dismissed", {});
          setOffer(null);
        }}
      >
        <XIcon aria-hidden />
      </Button>
    </aside>
  );
}
