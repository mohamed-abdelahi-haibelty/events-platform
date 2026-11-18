"use client";

import { BellIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { buttonVariants } from "@/components/ui/button-variants";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { listRecentNotificationsAction } from "../actions";
import type { PresentedNotification } from "../present";
import { MarkAllRead } from "./mark-all-read";
import { NotificationItems } from "./notification-items";
import { PushBanner } from "./push-banner";
import type { PushOfferContext } from "./push-offer";

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden
      data-testid="bell-count"
      className="absolute -end-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-caption font-bold text-destructive-foreground"
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}

/**
 * The bell in the top bar, with the unread count ("9+" beyond nine). On a phone it opens
 * the list page; on a computer, a panel with the latest few, loaded when it opens.
 */
export function NotificationBell({
  unread,
  context,
}: {
  unread: number;
  context: PushOfferContext;
}) {
  const t = useTranslations("notifications");
  const locale = useLocale();
  const [count, setCount] = useState(unread);
  const [items, setItems] = useState<PresentedNotification[] | null>(null);
  const label = count > 0 ? t("bellUnread", { count }) : t("bell");

  async function load() {
    const result = await listRecentNotificationsAction({}, locale);
    if (!result.ok) return;
    setItems(result.data.items);
    setCount(result.data.unread);
  }

  return (
    <>
      <Link
        href="/notifications"
        aria-label={label}
        className={cn(buttonVariants({ variant: "icon" }), "relative lg:hidden")}
      >
        <BellIcon aria-hidden />
        <UnreadBadge count={count} />
      </Link>
      <Popover onOpenChange={(open) => (open ? void load() : undefined)}>
        <PopoverTrigger
          aria-label={label}
          className={cn(buttonVariants({ variant: "icon" }), "relative hidden lg:inline-flex")}
        >
          <BellIcon aria-hidden />
          <UnreadBadge count={count} />
        </PopoverTrigger>
        <PopoverContent align="end" className="w-96 gap-3 p-4" data-testid="bell-panel">
          <div className="flex items-center justify-between gap-2">
            <PopoverTitle className="font-display text-h3 font-extrabold">
              {t("title")}
            </PopoverTitle>
            {count > 0 ? <MarkAllRead label={t("markAllRead")} onDone={() => void load()} /> : null}
          </div>
          {items === null ? null : items.length === 0 ? (
            <p className="text-small text-muted-foreground">{t("empty")}</p>
          ) : (
            <NotificationItems
              items={items}
              grouped={false}
              labels={{
                today: t("today"),
                thisWeek: t("thisWeek"),
                earlier: t("earlier"),
                new: t("new"),
              }}
            />
          )}
          <PushBanner context={context} source="bell" text={t("offBanner")} />
          <div className="flex justify-between gap-2 text-small font-bold">
            <Link href="/notifications" className="underline underline-offset-4">
              {t("seeAll")}
            </Link>
            <Link href="/profile/notifications" className="underline underline-offset-4">
              {t("settingsLink")}
            </Link>
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}
