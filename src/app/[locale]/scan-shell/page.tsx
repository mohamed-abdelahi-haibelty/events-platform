import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { MainContent } from "@/components/shell/main-content";
import { ScanReconnect } from "@/features/scan/components/scan-reconnect";

export const metadata: Metadata = { robots: { index: false } };

/** The public, data-free scanner shell the worker can safely precache. */
export default async function ScanShell() {
  const [navigation, t] = await Promise.all([
    getTranslations("navigation"),
    getTranslations("scanner"),
  ]);
  return (
    <MainContent className="flex flex-col gap-4 py-8">
      <h1 className="font-display text-h1">{navigation("scan")}</h1>
      <ScanReconnect message={t("reconnecting")} retry={t("retry")} />
    </MainContent>
  );
}
