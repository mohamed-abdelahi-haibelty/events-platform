import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";

import { MainContent } from "@/components/shell/main-content";
import { OfflineScannerShell } from "@/features/scan/components/offline-scanner-shell";
import { scannerMessages } from "@/features/scan/components/scan-messages";
import { loadMessages } from "@/lib/i18n/messages";

export const metadata: Metadata = { robots: { index: false } };

/** The private event document is never cached; only this data-free shell is. */
export default async function ScanShell() {
  const [navigation, locale] = await Promise.all([getTranslations("navigation"), getLocale()]);
  const messages = await loadMessages(locale);
  return (
    <MainContent className="flex max-w-xl flex-col gap-4 py-8">
      <h1 className="font-display text-h1">{navigation("scan")}</h1>
      <NextIntlClientProvider messages={scannerMessages(messages)}>
        <OfflineScannerShell />
      </NextIntlClientProvider>
    </MainContent>
  );
}
