import "server-only";

import { getTranslations } from "next-intl/server";

import type { EventButtonLabels } from "./event-button-form";
import type { SourceLabels } from "./source-fields";

export async function getSourceLabels(): Promise<SourceLabels> {
  const t = await getTranslations("seededEvents.source");
  return {
    sourceLabel: t("sourceLabel"),
    sourceLabelHint: t("sourceLabelHint"),
    sourceUrl: t("sourceUrl"),
    organizerName: t("organizerName"),
    organizerNameHint: t("organizerNameHint"),
    organizerWebsiteUrl: t("organizerWebsiteUrl"),
  };
}

export async function getButtonLabels(): Promise<EventButtonLabels> {
  const t = await getTranslations("seededEvents.button");
  return {
    title: t("title"),
    hint: t("hint"),
    modes: {
      register: t("modes.register"),
      external_link: t("modes.external_link"),
      contact: t("modes.contact"),
      none: t("modes.none"),
    },
    modeHints: {
      register: t("modeHints.register"),
      external_link: t("modeHints.external_link"),
      contact: t("modeHints.contact"),
      none: t("modeHints.none"),
    },
    ctaUrl: t("ctaUrl"),
    contactEmail: t("contactEmail"),
    contactPhone: t("contactPhone"),
    contactHint: t("contactHint"),
    save: t("save"),
    saving: t("saving"),
    saved: t("saved"),
  };
}
