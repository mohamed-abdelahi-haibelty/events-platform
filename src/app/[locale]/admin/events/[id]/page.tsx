import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { z } from "zod";

import { Timeline } from "@/components/admin/timeline";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getAuditWording } from "@/features/audit/components/describe";
import { listAuditLog } from "@/features/audit/queries";
import { EditorMessagesProvider } from "@/features/events/components/authoring/editor-messages-provider";
import { EventEditor } from "@/features/events/components/authoring/event-editor";
import { EventDecisionForm } from "@/features/events/components/moderation/event-decision-form";
import { EventButtonForm } from "@/features/events/components/seeded/event-button-form";
import { SeededDetailsForm } from "@/features/events/components/seeded/seeded-details-form";
import {
  getButtonLabels,
  getSourceLabels,
} from "@/features/events/components/seeded/seeded-labels";
import { getEventForOwner } from "@/features/events/queries";
import { editorStepOf } from "@/features/events/lib/editor-steps";
import { decisionsForEvent } from "@/features/events/lib/moderation";
import { getSeededFacts } from "@/features/events/seeded-queries";
import type { Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link, redirect } from "@/lib/i18n/navigation";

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
  const [source, button, facts] = await Promise.all([
    getSourceLabels(),
    getButtonLabels(),
    getSeededFacts(event.id),
  ]);
  return (
    <EditorMessagesProvider>
      <EventEditor
        event={event}
        step={step}
        organizer={null}
        locale={locale}
        now={new Date()}
        area="admin"
        adminMeta={
          facts ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {facts.pendingClaimId ? (
                <span className="flex flex-wrap items-center gap-2">
                  <Badge variant="warning">{t("list.claim.pending")}</Badge>
                  <Link
                    href={{ pathname: "/admin/claims/[id]", params: { id: facts.pendingClaimId } }}
                    className="inline-flex min-h-11 items-center font-semibold text-foreground underline underline-offset-4"
                  >
                    {t("list.action.claim")}
                  </Link>
                </span>
              ) : (
                <span>{t("list.claim.unclaimed")}</span>
              )}
              {event.ctaMode === "register" ? (
                <span>{t("list.registrations", { count: facts.registeredCount })}</span>
              ) : null}
              <span>
                {t("editor.addedBy", {
                  name: facts.addedBy || t("editor.formerMember"),
                  date: getAppFormatter({ locale }).dateTime(facts.createdAt, "eventCardDate"),
                })}
              </span>
              {event.sourceLabel ? (
                <span dir="auto">{t("editor.sourceLine", { source: event.sourceLabel })}</span>
              ) : null}
              <a
                href="#listing-admin"
                className="inline-flex min-h-11 items-center font-semibold text-foreground underline underline-offset-4"
              >
                {t("editor.toPanels")}
              </a>
            </div>
          ) : null
        }
        adminPanels={
          <section
            id="listing-admin"
            aria-labelledby="listing-admin-title"
            className="mt-3 flex scroll-mt-4 flex-col gap-3"
          >
            <h2 id="listing-admin-title" className="font-display text-h3">
              {t("editor.panels")}
            </h2>
            <div className="grid gap-3 xl:grid-cols-2 xl:items-start">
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
              <SeededEventDecisions event={event} locale={locale} />
              <SeededEventHistory eventId={event.id} locale={locale} />
            </div>
          </section>
        }
      />
    </EditorMessagesProvider>
  );
}

/** Taking a published listing down, with the moderation review's own confirmations. */
async function SeededEventDecisions({
  event,
  locale,
}: {
  event: NonNullable<Awaited<ReturnType<typeof getEventForOwner>>>;
  locale: Locale;
}) {
  const decisions = decisionsForEvent({ status: event.status, recheckPending: false });
  if (!decisions.includes("unpublish") && !decisions.includes("cancel")) return null;
  const t = await getTranslations("admin.eventReview");
  const title =
    event.translations.find((entry) => entry.locale === locale)?.title ??
    event.translations.find((entry) => entry.locale === event.contentLocale)?.title ??
    "";
  return (
    <Card className="gap-3 p-3 lg:p-4">
      <h3 className="text-body font-bold">{t("takeDown")}</h3>
      <FormMessagesProvider>
        <EventDecisionForm
          eventId={event.id}
          checks={null}
          next={null}
          choices={[
            {
              value: "unpublish",
              label: t("unpublish"),
              tone: "reject",
              confirm: {
                title: t("confirmStep.unpublish.title", { title }),
                consequence: t("confirmStep.unpublish.consequence"),
              },
            },
            {
              value: "cancel",
              label: t("cancel"),
              tone: "reject",
              confirm: {
                title: t("confirmStep.cancel.title", { title }),
                consequence: t("confirmStep.cancel.consequence"),
              },
            },
          ]}
          labels={{
            reason: t("decisionReason"),
            reasonPlaceholder: t("takeDownPlaceholder"),
            pending: t("pending"),
            done: t("done"),
            reasonMissing: t("reasonMissing"),
            back: t("cancelConfirm"),
          }}
        />
      </FormMessagesProvider>
    </Card>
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
      <h3 className="text-body font-bold">{t("history")}</h3>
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
