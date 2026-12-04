import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { NotificationMessagesProvider } from "@/features/notifications/components/notification-messages-provider";
import { NotificationSettings } from "@/features/notifications/components/notification-settings";
import { getNotificationSettings, getPushPromptContext } from "@/features/notifications/queries";
import { AccountNavigation } from "@/features/profile/components/account-navigation";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notifications");
  return { title: t("title") };
}

/** Account → Notifications: this device, the categories, quiet hours and the devices. */
export default async function NotificationSettingsPage() {
  const t = await getTranslations("notifications");
  const locale: Locale = await getLocale();
  const [settings, context] = await Promise.all([
    getNotificationSettings(),
    getPushPromptContext(),
  ]);
  if (!settings || !context) return null;
  const format = getAppFormatter({ locale });
  const devices = settings.devices.map((device) => ({
    id: device.id,
    endpoint: device.endpoint,
    label: device.label,
    since: t("settings.since", {
      label: device.label,
      date: format.dateTime(new Date(device.createdAt), "eventDayMonth"),
    }),
    seen: device.lastSuccessAt
      ? t("settings.seen", {
          label: device.label,
          date: format.dateTime(new Date(device.lastSuccessAt), "eventDayMonth"),
        })
      : t("settings.added", {
          label: device.label,
          date: format.dateTime(new Date(device.createdAt), "eventDayMonth"),
        }),
  }));
  return (
    <>
      <PageHeader title={t("title")} titleClassName="lg:text-[32px]" />
      <AccountNavigation />
      {/* From `lg` the intro sits right under the title, and the settings use the full width. */}
      <p className="mt-4 max-w-2xl text-body text-muted-foreground lg:-mt-3 lg:max-w-none">
        {t("settings.intro")}
      </p>
      <div className="mt-4 max-w-2xl lg:mt-0 lg:max-w-none">
        <NotificationMessagesProvider>
          <NotificationSettings
            context={context}
            preferences={settings.preferences}
            devices={devices}
          />
        </NotificationMessagesProvider>
      </div>
    </>
  );
}
