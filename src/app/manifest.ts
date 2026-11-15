import type { MetadataRoute } from "next";
import { getTranslations } from "next-intl/server";

import { DEFAULT_LOCALE } from "@/lib/config";
import { buildManifest } from "@/lib/pwa/manifest";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const t = await getTranslations({ locale: DEFAULT_LOCALE, namespace: "pwa.manifest" });
  return buildManifest({
    description: t("description"),
    screenshotNarrow: t("screenshotNarrow"),
    screenshotWide: t("screenshotWide"),
    shortcutRegistrations: t("shortcutRegistrations"),
    shortcutScan: t("shortcutScan"),
  });
}
