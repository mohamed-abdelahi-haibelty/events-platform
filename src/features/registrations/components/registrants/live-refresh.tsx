"use client";

import { RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { REGISTRANTS } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * Keeps the list current without websockets: it refreshes when the tab regains focus
 * and, while the event is active, every 30 seconds as long as the tab is visible.
 * Outside the active window it refreshes on focus and on demand only.
 */
export function LiveRefresh({ live }: { live: boolean }) {
  const t = useTranslations("registrants.live");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const refresh = () => startTransition(() => router.refresh());
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    const timer = live
      ? window.setInterval(() => {
          if (document.visibilityState === "visible") refresh();
        }, REGISTRANTS.pollIntervalMs)
      : undefined;
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [live, router]);

  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        className="bg-card"
        onClick={() => startTransition(() => router.refresh())}
        aria-busy={pending}
      >
        <RefreshCwIcon aria-hidden className={cn(pending && "motion-safe:animate-spin")} />
        {t("refresh")}
      </Button>
      <p className="text-small text-muted-foreground">{live ? t("auto") : t("manual")}</p>
    </div>
  );
}
