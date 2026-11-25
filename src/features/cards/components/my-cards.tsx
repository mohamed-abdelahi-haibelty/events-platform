"use client";

import { ChevronRightIcon, TicketIcon, WifiOffIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";

import { cardColorStyle } from "@/lib/cards/appearance";
import type { OfflineCard } from "@/lib/pwa/idb";

import type { SyncedCard } from "../lib/device-sync";
import { readOfflineCards, syncOwnCards } from "../offline";
import { CheckInStamp } from "@/components/check-in-stamp";
import { contentProps } from "@/lib/i18n/content-language";

type Shown = Pick<
  OfflineCard,
  | "cardToken"
  | "path"
  | "title"
  | "titleLocale"
  | "startsAt"
  | "timeZone"
  | "status"
  | "checkedInAt"
  | "cardColors"
>;

/**
 * Keeps the signed-in person's cards on the device. Online, the account's list is
 * written to the device (IndexedDB), upcoming cards are saved for offline use and
 * cancelled ones removed, and `children` (the account's list) is shown. Offline (this
 * page then comes from the device), the cards are read back from IndexedDB and listed
 * instead. Links are full page loads, so the worker answers them from its saved copies.
 */
export function MyCards({
  cards,
  listPath,
  children,
}: {
  cards: SyncedCard[];
  listPath: string;
  children: ReactNode;
}) {
  const t = useTranslations("cardPage.myCards");
  const format = useFormatter();
  const [shown, setShown] = useState<Shown[]>(cards);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (navigator.onLine) {
      void syncOwnCards(cards, listPath);
      return;
    }
    void readOfflineCards().then((device) => {
      setOffline(true);
      if (device.length) setShown(device);
    });
  }, [cards, listPath]);

  if (!offline) return children;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="my-cards-title">
      <h2 id="my-cards-title" className="font-display text-h3 font-extrabold">
        {t("title")}
      </h2>
      <p className="flex items-center gap-2 rounded-lg bg-brand-sky p-4 text-small font-medium">
        <WifiOffIcon aria-hidden className="size-5 shrink-0" />
        {t("offline")}
      </p>
      <ul className="flex flex-col gap-2.5" data-testid="my-cards">
        {shown.map((card) => (
          <li key={card.cardToken}>
            <a
              href={card.path}
              className="flex min-h-16 items-center gap-3 rounded-lg bg-card p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-lime"
                style={cardColorStyle(card.cardColors)}
              >
                <TicketIcon aria-hidden className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span {...contentProps(card.titleLocale, "block truncate font-bold")}>
                  {card.title}
                </span>
                <span className="block text-small text-muted-foreground">
                  {format.dateTime(new Date(card.startsAt), {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    timeZone: card.timeZone,
                    numberingSystem: "latn",
                  })}
                  {card.status === "cancelled" ? (
                    <span className="ms-2 font-bold text-destructive">{t("cancelled")}</span>
                  ) : null}
                </span>
                {card.checkedInAt && card.status === "confirmed" ? (
                  <span className="mt-1 block">
                    <CheckInStamp at={card.checkedInAt} timeZone={card.timeZone} />
                  </span>
                ) : null}
              </span>
              <span className="sr-only">{t("open")}</span>
              <ChevronRightIcon aria-hidden className="size-5 shrink-0 rtl:-scale-x-100" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
