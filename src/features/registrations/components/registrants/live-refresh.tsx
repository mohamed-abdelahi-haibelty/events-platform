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
 * Outside the active window it refreshes on focus and on demand only. The time of the
 * last server render says how fresh the list is, with a "Live" mark while it polls.
 */
export function LiveRefresh({ live, updatedAt }: { live: boolean; updatedAt: string }) {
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
    <div className="flex w-full items-center justify-between gap-2 md:w-auto">
      <p className="flex items-center gap-1.5 text-small whitespace-nowrap text-muted-foreground">
        {live ? (
          <>
            <span aria-hidden className="size-2 rounded-full bg-success" />
            <span className="font-semibold text-foreground">{t("on")}</span>
            <span aria-hidden>·</span>
          </>
        ) : null}
        <span className="tabular-nums">{t("updated", { time: updatedAt })}</span>
      </p>
      <Button
        type="button"
        variant="ghost"
        className="bg-muted"
        onClick={() => startTransition(() => router.refresh())}
        aria-busy={pending}
      >
        <RefreshCwIcon aria-hidden className={cn(pending && "motion-safe:animate-spin")} />
        <span className="sr-only sm:not-sr-only">{t("refresh")}</span>
      </Button>
    </div>
  );
}
