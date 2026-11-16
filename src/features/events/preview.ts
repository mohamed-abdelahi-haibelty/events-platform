import type { Locale } from "@/lib/config";

import type { PublicEvent, readEditorEvent } from "./queries";

type EditorEvent = NonNullable<Awaited<ReturnType<typeof readEditorEvent>>>;
export type PreviewOrganizer = PublicEvent["organizer"];

/**
 * The public page's data for an unpublished event, as it will look once published: the
 * organizer's review step and the moderator's review both render it (inert).
 */
export function previewOf(
  event: EditorEvent,
  organizer: PreviewOrganizer,
  locale: Locale,
): PublicEvent | null {
  const translation =
    event.translations.find((entry) => entry.locale === locale) ??
    event.translations.find((entry) => entry.locale === event.contentLocale) ??
    event.translations[0];
  if (!translation) return null;
  return {
    ...event,
    status: event.status === "cancelled" ? "cancelled" : "published",
    organizer,
    translation,
    days: event.days.map(({ startsAt, endsAt, label }) => ({ startsAt, endsAt, label })),
  };
}
