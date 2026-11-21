import { CheckIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";

export function CheckInStamp({
  at,
  timeZone,
  ticket = false,
}: {
  at: Date | string;
  timeZone: string;
  ticket?: boolean;
}) {
  const t = useTranslations("cardPage.checkedIn");
  const locale = useLocale() as Locale;
  const format = getAppFormatter({ locale, timeZone });
  const date = new Date(at);

  return (
    <span
      data-testid="check-in-stamp"
      className={
        ticket
          ? "rc-stamp-content"
          : "inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-full bg-success-foreground px-2.5 py-1 text-small font-bold text-success ring-1 ring-success ring-inset"
      }
    >
      <CheckIcon aria-hidden className={ticket ? "rc-stamp-check" : "size-4 shrink-0"} />
      <span className={ticket ? "rc-stamp-label" : undefined}>{t("label")}</span>
      <time dateTime={date.toISOString()} className={ticket ? "rc-stamp-time" : undefined}>
        <bdi>
          {t("when", {
            date: format.dateTime(date, "eventDayMonth"),
            time: format.dateTime(date, "eventTime"),
          })}
        </bdi>
      </time>
    </span>
  );
}
