import "server-only";

import { getMessages, getTranslations } from "next-intl/server";

import type { Locale } from "@/lib/config";

import type { CardView } from "../../queries";
import type { TemplateEvent } from "../../template-queries";
import { templateSample } from "../../template-samples";
import type { PreviewSamples } from "../template-preview";

const PREVIEW_EVENTS = 5;

/**
 * What a preview can show, in French and Arabic: the sample, long names (to test
 * wrapping), and the organizer's next events with their real title, date and venue.
 * The participant's name and QR stay samples.
 */
export async function previewSamples({
  organizer,
  events = [],
  locale,
}: {
  organizer: CardView["organizer"] | undefined;
  events?: readonly TemplateEvent[];
  locale: Locale;
}): Promise<PreviewSamples> {
  const t = await getTranslations({ locale, namespace: "cardTemplates" });
  const now = new Date();
  const upcoming = events.filter((event) => event.endsAt > now).slice(0, PREVIEW_EVENTS);
  const build = async (language: "fr" | "ar") => {
    const [sample, messages] = await Promise.all([
      templateSample(language),
      getMessages({ locale: language }),
    ]);
    const tSample = await getTranslations({ locale: language, namespace: "cardTemplates" });
    const tArtwork = await getTranslations({ locale: language, namespace: "cardArtwork" });
    const base: CardView = organizer !== undefined ? { ...sample, organizer } : sample;
    return {
      messages: { card: messages.card },
      variants: [
        { key: "sample", label: t("previewTools.sample"), card: base },
        {
          key: "long",
          label: t("previewTools.long"),
          card: {
            ...base,
            firstName: tArtwork("samples.longFirst"),
            lastName: tArtwork("samples.longLast"),
            event: { ...base.event, title: tSample("sample.longTitle") },
          },
        },
        ...upcoming.map((event) => ({
          key: `event:${event.id}`,
          label: t("previewTools.event", { event: event.title }),
          card: {
            ...base,
            event: {
              ...base.event,
              title: language === "ar" ? event.titleAr : event.titleFr,
              startsAt: event.startsAt,
              endsAt: event.endsAt,
              timeZone: event.timezone,
              isOnline: event.isOnline,
              venue:
                [event.venueName, language === "ar" ? event.cityAr : event.cityFr]
                  .filter(Boolean)
                  .join(language === "ar" ? "، " : ", ") || null,
            },
          },
        })),
      ],
    };
  };
  const [fr, ar] = await Promise.all([build("fr"), build("ar")]);
  return { fr, ar };
}
