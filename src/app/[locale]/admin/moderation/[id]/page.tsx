import { ArrowLeftIcon, ArrowRightIcon, ExternalLinkIcon, InfoIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";

import { Timeline } from "@/components/admin/timeline";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { StatusBadge } from "@/components/status-badge";
import { Card } from "@/components/ui/card";
import {
  EVENT_BADGE,
  eventStatusLabels,
} from "@/features/events/components/authoring/own-event-list";
import { EventDetail } from "@/features/events/components/event-page/event-detail";
import { EventButtonForm } from "@/features/events/components/seeded/event-button-form";
import { getButtonLabels } from "@/features/events/components/seeded/seeded-labels";
import {
  EventDecisionForm,
  type ModerationCheck,
} from "@/features/events/components/moderation/event-decision-form";
import { decisionsForEvent, type EventDecision } from "@/features/events/lib/moderation";
import {
  getEventForModeration,
  getNextEventToModerate,
  listEventTimeline,
} from "@/features/events/moderation-queries";
import { previewOf } from "@/features/events/preview";
import { getReviewLabels } from "@/features/organizers/components/review-labels";
import { localizedName } from "@/features/taxonomy/lib/names";
import { listCities } from "@/features/taxonomy/queries";
import { DEFAULT_TIME_ZONE, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.moderation");
  return { title: t("title") };
}

const AUDIT_KEYS = {
  "event.submitted": "submitted",
  "event.submission_withdrawn": "withdrawn",
  "event.published": "published",
  "event.returned": "returned",
  "event.recheck_confirmed": "recheckConfirmed",
  "event.unpublished": "unpublished",
  "event.cancelled": "cancelled",
  "event.duplicated": "duplicated",
  "event.dates_changed": "datesChanged",
  "event.venue_changed": "venueChanged",
  "event.seeded": "seeded",
  "event.button_changed": "buttonChanged",
  "event.claimed": "claimed",
} as const;

export default async function AdminEventReviewPage({
  params,
}: PageProps<"/[locale]/admin/moderation/[id]">) {
  const { id } = await params;
  const locale = (await getLocale()) as Locale;
  const [event, timeline, nextId] = await Promise.all([
    getEventForModeration(id),
    listEventTimeline(id),
    getNextEventToModerate(id, locale),
  ]);
  if (!event) notFound();
  // "Is the date still ahead?" is a request-time question.
  await connection();
  const now = new Date();
  const [statuses, organizerLabels, cities] = await Promise.all([
    eventStatusLabels(),
    getReviewLabels(),
    listCities(),
  ]);
  const t = await getTranslations("admin.eventReview");
  const buttonLabels = await getButtonLabels();
  const tAudit = await getTranslations("admin.eventAudit");
  // The event's own dates in its time zone; the console's timestamps in the platform's.
  const eventFormat = getAppFormatter({ locale, timeZone: event.timezone });
  const adminFormat = getAppFormatter({ locale, timeZone: DEFAULT_TIME_ZONE });
  const main =
    event.translations.find((entry) => entry.locale === locale) ??
    event.translations.find((entry) => entry.locale === event.contentLocale) ??
    event.translations[0];
  const title = main?.title ?? "";
  const { organizer } = event;
  const city = cities.find((entry) => entry.id === event.cityId);

  const auditLabels: Record<(typeof AUDIT_KEYS)[keyof typeof AUDIT_KEYS], string> = {
    submitted: tAudit("submitted"),
    withdrawn: tAudit("withdrawn"),
    published: tAudit("published"),
    returned: tAudit("returned"),
    recheckConfirmed: tAudit("recheckConfirmed"),
    unpublished: tAudit("unpublished"),
    cancelled: tAudit("cancelled"),
    duplicated: tAudit("duplicated"),
    datesChanged: tAudit("datesChanged"),
    venueChanged: tAudit("venueChanged"),
    seeded: tAudit("seeded"),
    buttonChanged: tAudit("buttonChanged"),
    claimed: tAudit("claimed"),
  };
  const decisionLabels: Record<EventDecision, string> = {
    publish: t("publish"),
    return: t("return"),
    confirm: t("confirm"),
    unpublish: t("unpublish"),
    cancel: t("cancel"),
  };
  const decisions = decisionsForEvent({
    status: event.status,
    recheckPending: event.recheckRequestedAt !== null,
  });
  const dateFact = `${eventFormat.dateTime(event.startsAt, "adminDateTime")} – ${eventFormat.dateTime(event.endsAt, "adminDateTime")} (${event.timezone})`;
  const venueFact = event.isOnline
    ? t("online")
    : [event.venueName, event.venueAddress, city && localizedName(city, locale)]
        .filter(Boolean)
        .join(", ") || t("noVenue");
  const checks: ModerationCheck[] = [
    {
      name: "checkOrganizer",
      label: t("checkOrganizer"),
      fact: organizer
        ? `${organizer.name} · ${organizerLabels.statuses[organizer.status]}`
        : t("noOrganizer"),
    },
    {
      name: "checkDate",
      label: t("checkDate"),
      fact: dateFact,
      ...(event.startsAt < now ? { warning: t("pastDate") } : {}),
    },
    { name: "checkVenue", label: t("checkVenue"), fact: venueFact },
  ];
  const preview = previewOf(
    event,
    organizer
      ? {
          id: organizer.id,
          name: organizer.name,
          slug: organizer.slug,
          logoPublicId: organizer.logoPublicId,
          websiteUrl: organizer.websiteUrl,
          contactEmail: organizer.contactEmail,
          contactPhone: organizer.contactPhone,
        }
      : null,
    locale,
  );
  const subtitle =
    event.status === "published" && event.recheckRequestedAt
      ? t("changed", { date: adminFormat.dateTime(event.recheckRequestedAt, "adminDateTime") })
      : event.submittedAt
        ? t("submitted", {
            date: adminFormat.dateTime(event.submittedAt, "adminDateTime"),
            name: organizer?.name ?? event.sourceLabel ?? "",
          })
        : null;
  const isPublic = event.status === "published" || event.status === "cancelled";
  // Returning, unpublishing and cancelling need a reason and a second press.
  const confirmations: Partial<Record<EventDecision, { title: string; consequence: string }>> = {
    return: {
      title: t("confirmStep.return.title", { title }),
      consequence: t("confirmStep.return.consequence"),
    },
    unpublish: {
      title: t("confirmStep.unpublish.title", { title }),
      consequence: t("confirmStep.unpublish.consequence"),
    },
    cancel: {
      title: t("confirmStep.cancel.title", { title }),
      consequence: t("confirmStep.cancel.consequence"),
    },
  };
  const next = nextId
    ? {
        href: { pathname: "/admin/moderation/[id]" as const, params: { id: nextId } },
        label: t("nextEvent"),
      }
    : null;

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <Link
        href="/admin/moderation"
        className="flex min-h-11 w-fit items-center gap-2 rounded-sm text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ArrowLeftIcon aria-hidden className="size-4.5 rtl:-scale-x-100" />
        {t("back")}
      </Link>
      <div className="grid items-start gap-gutter lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-4">
        <Card className="gap-4 p-3 lg:p-5">
          <header className="flex flex-wrap items-start gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <h1 className="font-display text-h1 break-words" dir="auto">
                {title}
              </h1>
              {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
            </div>
            <StatusBadge status={EVENT_BADGE[event.status]} label={statuses[event.status]} />
          </header>

          {event.moderationReason ? (
            <section className="flex flex-col gap-1 rounded-md bg-muted px-3 py-2.5">
              <h2 className="text-xs text-muted-foreground">{t("currentReason")}</h2>
              <p className="text-sm font-semibold whitespace-pre-line" dir="auto">
                {event.moderationReason}
              </p>
            </section>
          ) : null}

          <p className="flex items-start gap-2 rounded-md bg-brand-sky px-3 py-2.5 text-sm font-medium">
            <InfoIcon aria-hidden className="mt-0.5 size-4.5 shrink-0" />
            {t("qualityNote")}
          </p>

          <section className="flex flex-col gap-2">
            <h2 className="text-body font-bold">{t("decision")}</h2>
            {decisions.length === 0 ? (
              <div className="flex flex-col gap-1">
                <p className="text-sm text-muted-foreground">{t("noDecision")}</p>
                {next ? (
                  <Link
                    href={next.href}
                    className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold underline underline-offset-4"
                  >
                    {next.label}
                    <ArrowRightIcon aria-hidden className="size-4 rtl:-scale-x-100" />
                  </Link>
                ) : null}
              </div>
            ) : (
              <FormMessagesProvider>
                <EventDecisionForm
                  eventId={event.id}
                  checks={
                    decisions.includes("publish")
                      ? {
                          title: t("checks"),
                          hint: t("checksHint"),
                          missing: t("checksMissing", { count: checks.length }),
                          items: checks,
                        }
                      : null
                  }
                  choices={decisions.map((decision) => ({
                    value: decision,
                    label: decisionLabels[decision],
                    tone: decision === "publish" || decision === "confirm" ? "approve" : "reject",
                    confirm: confirmations[decision],
                  }))}
                  labels={{
                    reason: t("decisionReason"),
                    reasonPlaceholder: t("reasonPlaceholder"),
                    pending: t("pending"),
                    done: t("done"),
                    reasonMissing: t("reasonMissing"),
                    back: t("cancelConfirm"),
                  }}
                  next={next}
                />
              </FormMessagesProvider>
            )}
          </section>
        </Card>

        <div className="flex flex-col gap-gutter lg:gap-4">
          <FormMessagesProvider>
            <EventButtonForm
              eventId={event.id}
              initial={{
                ctaMode: event.ctaMode,
                ctaUrl: event.ctaUrl,
                contactEmail: event.contactEmail,
                contactPhone: event.contactPhone,
              }}
              labels={buttonLabels}
            />
          </FormMessagesProvider>
          <Card className="gap-2 p-3 lg:p-4">
            <h2 className="text-body font-bold">{t("organizer")}</h2>
            {organizer ? (
              <>
                <p className="flex flex-wrap items-center gap-2 text-sm font-bold" dir="auto">
                  {organizer.name}
                  <StatusBadge
                    status={organizer.status}
                    label={organizerLabels.statuses[organizer.status]}
                  />
                </p>
                <Link
                  href={{ pathname: "/admin/organizers/[id]", params: { id: organizer.id } }}
                  className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
                >
                  {t("openOrganizer")}
                </Link>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t("noOrganizer")}</p>
            )}
            {isPublic ? (
              <Link
                href={{ pathname: "/events/[slug]", params: { slug: event.slug } }}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4"
              >
                {t("publicPage")}
                <ExternalLinkIcon aria-hidden className="size-4" />
              </Link>
            ) : null}
          </Card>
          <Card className="gap-3 p-3 lg:p-4">
            <h2 className="text-body font-bold">{t("history")}</h2>
            <Timeline
              label={t("history")}
              empty={t("historyEmpty")}
              entries={timeline.map((entry) => ({
                id: entry.id,
                label:
                  entry.action in AUDIT_KEYS
                    ? auditLabels[AUDIT_KEYS[entry.action as keyof typeof AUDIT_KEYS]]
                    : tAudit("other"),
                actor:
                  entry.actorRole === "system"
                    ? t("system")
                    : entry.actorName ||
                      (entry.actorRole === "admin" ? t("administrator") : t("unknownActor")),
                at: entry.createdAt.toISOString(),
                atLabel: adminFormat.dateTime(entry.createdAt, "adminDateTime"),
                reason: entry.reason,
              }))}
            />
          </Card>
        </div>
      </div>

      {preview ? (
        <section aria-label={t("preview")} className="flex flex-col gap-2">
          <h2 className="text-body font-bold">{t("preview")}</h2>
          <div
            inert
            className="rounded-lg outline-2 outline-offset-4 outline-border outline-dashed"
          >
            <EventDetail event={preview} locale={locale} now={now} preview />
          </div>
        </section>
      ) : null}
    </div>
  );
}
