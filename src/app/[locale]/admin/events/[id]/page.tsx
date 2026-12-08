import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { z } from "zod";

import { Timeline } from "@/components/admin/timeline";
import { Card } from "@/components/ui/card";
import { getAuditWording } from "@/features/audit/components/describe";
import { listAuditLog } from "@/features/audit/queries";
import { EditorMessagesProvider } from "@/features/events/components/authoring/editor-messages-provider";
import { EventEditor } from "@/features/events/components/authoring/event-editor";
import { EventButtonForm } from "@/features/events/components/seeded/event-button-form";
import { SeededDetailsForm } from "@/features/events/components/seeded/seeded-details-form";
import {
  getButtonLabels,
  getSourceLabels,
} from "@/features/events/components/seeded/seeded-labels";
import { getEventForOwner } from "@/features/events/queries";
import { editorStepOf } from "@/features/events/lib/editor-steps";
import type { Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { getAppFormatter } from "@/lib/i18n/format";
import { redirect } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("eventEditor");
  return { title: t("metaTitle") };
}

// Addresses of the former eight steps open the step that now holds them.
const searchSchema = z.object({
  step: z.string().optional().catch(undefined).transform(editorStepOf),
});

/**
 * An added event in the step editor. Once claimed it belongs to its organizer: the
 * administrator's view is then the moderation review (any event, any status).
 */
export default async function AdminEditEventPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/events/[id]">) {
  const [{ id }, { step }] = await Promise.all([
    params,
    searchParams.then((value) => searchSchema.parse(value)),
  ]);
  const locale = (await getLocale()) as Locale;
  const event = z.uuid().safeParse(id).success
    ? await getEventForOwner(id).catch((error: unknown) => {
        if (error instanceof AppError && error.code === "FORBIDDEN") return null;
        throw error;
      })
    : null;
  if (!event || event.organizerId)
    redirect({ locale, href: { pathname: "/admin/moderation/[id]", params: { id } } });
  if (!event) return null;
  await connection();
  const t = await getTranslations("seededEvents");
  const [source, button] = await Promise.all([getSourceLabels(), getButtonLabels()]);
  return (
    <EditorMessagesProvider>
      <EventEditor
        event={event}
        step={step}
        organizer={null}
        locale={locale}
        now={new Date()}
        area="admin"
        adminPanels={
          <>
            <SeededDetailsForm
              eventId={event.id}
              initial={{
                sourceLabel: event.sourceLabel ?? "",
                sourceUrl: event.sourceUrl ?? "",
                organizerName: event.organizerName ?? "",
                organizerWebsiteUrl: event.organizerWebsiteUrl ?? "",
              }}
              labels={{
                title: t("source.title"),
                fields: source,
                save: t("source.save"),
                saving: t("source.saving"),
                saved: t("source.saved"),
              }}
            />
            <EventButtonForm
              eventId={event.id}
              initial={{
                ctaMode: event.ctaMode,
                ctaUrl: event.ctaUrl,
                contactEmail: event.contactEmail,
                contactPhone: event.contactPhone,
              }}
              labels={button}
              note={t("button.seededRegisterNote")}
            />
          </>
        }
      />
      <SeededEventHistory eventId={event.id} locale={locale} />
    </EditorMessagesProvider>
  );
}

async function SeededEventHistory({ eventId, locale }: { eventId: string; locale: Locale }) {
  const t = await getTranslations("admin.eventReview");
  const [log, wording] = await Promise.all([
    listAuditLog({ entityType: "event", entity: eventId }, null, locale),
    getAuditWording(locale),
  ]);
  const format = getAppFormatter({ locale });
  return (
    <Card className="gap-3 p-3 lg:p-4">
      <h2 className="text-body font-bold">{t("history")}</h2>
      <Timeline
        label={t("history")}
        empty={t("historyEmpty")}
        entries={log.rows.map((entry) => ({
          id: entry.id,
          label: wording.describe(entry),
          actor: wording.actor(entry),
          at: entry.createdAt.toISOString(),
          atLabel: format.dateTime(entry.createdAt, "adminDateTime"),
          reason: entry.metadata.reason ?? null,
        }))}
      />
    </Card>
  );
}
