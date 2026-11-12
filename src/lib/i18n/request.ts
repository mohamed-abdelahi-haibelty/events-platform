import { hasLocale, type Messages } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { notFound } from "next/navigation";
import * as rootParams from "next/root-params";

import { DEFAULT_TIME_ZONE } from "../config";
import { formats } from "./formats";
import { routing } from "./routing";

/**
 * Per-request next-intl configuration (wired in `next.config.ts`).
 *
 * The locale comes from the `[locale]` root parameter, which keeps every locale page
 * statically renderable. Server Actions and route handlers have no root parameters:
 * they pass the locale explicitly (`getTranslations({ locale, namespace })`).
 */
export default getRequestConfig(async ({ locale: requested }) => {
  const locale = requested ?? (await rootParams.locale());
  if (!hasLocale(routing.locales, locale)) notFound();

  const messages = (await import(`../../messages/${locale}.json`)) as { default: Messages };

  return {
    locale,
    messages: messages.default,
    timeZone: DEFAULT_TIME_ZONE,
    formats,
  };
});
