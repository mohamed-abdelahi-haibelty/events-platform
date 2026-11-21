"use client";

import { CheckIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import type { OfflineCard } from "@/lib/pwa/idb";

import { forgetCard, saveCardForOffline } from "../offline";

type Props = {
  card: Omit<OfflineCard, "savedAt" | "savedCheckedInAt" | "savedDesignRevision">;
  /** Other pages to save with it (the account list, for the signed-in owner). */
  alsoSave: string[];
};

/**
 * Saves the card for offline use on every online view (so a QR turned on later is
 * picked up), removes it from the device once cancelled, and says when it was saved.
 */
export function CardOfflineStatus({ card, alsoSave }: Props) {
  const t = useTranslations("cardPage.offline");
  const format = useFormatter();
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const { cardToken, path, status, checkedInAt, designRevision } = card;

  useEffect(() => {
    let active = true;
    if (status === "cancelled") void forgetCard(cardToken, path);
    else
      void saveCardForOffline(card, alsoSave).then((date) => {
        if (active) setSavedAt(date);
      });
    return () => {
      active = false;
    };
    // The card fields are fixed for this page; saving once per view is the intent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardToken, path, status, checkedInAt, designRevision]);

  if (!savedAt) return null;
  return (
    <div
      className="flex items-center gap-3 rounded-lg bg-card p-4 print:hidden"
      data-testid="card-offline-status"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground">
        <CheckIcon aria-hidden className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="text-body font-bold">{t("title")}</p>
        <p className="text-small text-muted-foreground">
          {t("savedOn", {
            date: format.dateTime(new Date(savedAt), {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
              hourCycle: "h23",
              numberingSystem: "latn",
            }),
          })}
        </p>
      </div>
    </div>
  );
}
