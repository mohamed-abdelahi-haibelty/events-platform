import type { Metadata } from "next";
import { SettingsIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button-variants";
import { MarkAllRead } from "@/features/notifications/components/mark-all-read";
import { NotificationItems } from "@/features/notifications/components/notification-items";
import { NotificationMessagesProvider } from "@/features/notifications/components/notification-messages-provider";
import { PushBanner } from "@/features/notifications/components/push-banner";
import { presentNotifications } from "@/features/notifications/present";
import {
  countUnreadNotifications,
  getPushPromptContext,
  listNotifications,
} from "@/features/notifications/queries";
import type { Locale } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notifications");
  return { title: t("title") };
}

/**
 * Every notification of the last 30 days, pushed or not, newest first: the in-app copy
 * behind the bell. Turning push on is offered here, never required.
 */
export default async function NotificationsPage() {
  const t = await getTranslations("notifications");
  const locale: Locale = await getLocale();
  const [items, unread, context] = await Promise.all([
    listNotifications(),
    countUnreadNotifications(),
    getPushPromptContext(),
  ]);
  if (!items || !context) return null;
  // After the session is read: the groups depend on the current day.
  const presented = presentNotifications(items, locale, new Date());
  return (
    <NotificationMessagesProvider>
      <PageHeader
        title={t("title")}
        titleClassName="lg:text-[32px]"
        action={
          <Link
            href="/profile/notifications"
            aria-label={t("settingsLink")}
            className={cn(buttonVariants({ variant: "icon" }))}
          >
            <SettingsIcon aria-hidden />
          </Link>
        }
      />
      <div className="mt-4 flex max-w-2xl flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-small font-semibold text-muted-foreground" data-testid="unread-count">
            {t("unread", { count: unread })}
          </p>
          {unread > 0 ? <MarkAllRead label={t("markAllRead")} /> : null}
        </div>
        <PushBanner context={context} source="bell" text={t("offBanner")} />
        {presented.length === 0 ? (
          <EmptyState
            message={t("empty")}
            action={<p className="text-small">{t("emptyHint")}</p>}
          />
        ) : (
          <NotificationItems
            items={presented}
            labels={{
              today: t("today"),
              thisWeek: t("thisWeek"),
              earlier: t("earlier"),
              new: t("new"),
            }}
          />
        )}
        <p className="text-center text-small text-muted-foreground">{t("retention")}</p>
      </div>
    </NotificationMessagesProvider>
  );
}
