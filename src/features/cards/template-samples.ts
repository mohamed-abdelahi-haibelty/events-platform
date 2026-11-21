import { getLocale, getTranslations } from "next-intl/server";

import { DEFAULT_TIME_ZONE, type Locale } from "@/lib/config";
import { STANDARD_CARD_TEMPLATE } from "./lib/template";
import type { CardView } from "./queries";

const sampleDate = new Date("2026-11-20T21:00:00Z");

export async function templateSample(locale?: Locale): Promise<CardView> {
  const language = locale ?? (await getLocale());
  const t = await getTranslations({ locale: language, namespace: "cardTemplates" });
  return {
    checkedInAt: null,
    state: "valid",
    qrToken: null,
    firstName: t("sample.firstName"),
    lastName: t("sample.lastName"),
    reference: "3E4F-5A6B",
    registeredAt: sampleDate,
    cancelledAt: null,
    event: {
      slug: "sample",
      title: t("sample.title"),
      typeName: t("sample.type"),
      isFree: true,
      priceText: null,
      startsAt: sampleDate,
      endsAt: sampleDate,
      timeZone: DEFAULT_TIME_ZONE,
      venue: t("sample.venue"),
      isOnline: false,
      coverPublicId: null,
    },
    organizer: { name: t("sample.organizer"), logoPublicId: null },
    template: STANDARD_CARD_TEMPLATE.config,
  };
}
