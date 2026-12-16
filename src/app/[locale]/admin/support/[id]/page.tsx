import { ArrowLeftIcon, ExternalLinkIcon, MailIcon, PhoneIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { Timeline } from "@/components/admin/timeline";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { StatusBadge } from "@/components/status-badge";
import { Card } from "@/components/ui/card";
import { AGENCY_METHOD } from "@/features/support/content";
import {
  SupportAssignForm,
  SupportNotesForm,
  SupportStatusForm,
} from "@/features/support/components/admin-support-forms";
import { getSupportLabels, SUPPORT_BADGE } from "@/features/support/components/support-labels";
import { supportParamsSchema, supportQuery } from "@/features/support/lib/list";
import { nextStatuses, SUPPORT_STATUSES, type SupportStatus } from "@/features/support/lib/status";
import {
  getSupportRequestForAdmin,
  listSupportOwners,
  type AdminSupportRequest,
} from "@/features/support/queries";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminSupport.detail");
  return { title: t("title") };
}

const asStatus = (value: string | null) =>
  SUPPORT_STATUSES.find((status) => status === value) ?? null;

/**
 * One support request: what the organizer asked, the event's public information and
 * registered count (never its registrations), its handling and its history, beside the
 * agency's method and rates.
 */
export default async function AdminSupportRequestPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/support/[id]">) {
  const { id } = await params;
  const listQuery = supportQuery(supportParamsSchema.parse(await searchParams));
  const locale = (await getLocale()) as Locale;
  const [data, owners] = await Promise.all([
    getSupportRequestForAdmin(id, locale),
    listSupportOwners(),
  ]);
  if (!data) notFound();
  const { request, event, history } = data;
  const t = await getTranslations("adminSupport.detail");
  const labels = await getSupportLabels();
  const format = getAppFormatter({ locale });
  const ownerName = (userId: string | null) =>
    owners.find((owner) => owner.id === userId)?.name ?? null;

  const timelineLabel = (entry: AdminSupportRequest["history"][number]) => {
    switch (entry.action) {
      case "support_request.created":
        return t("timeline.created");
      case "support_request.status_changed": {
        const to = asStatus(entry.to);
        return to ? t("timeline.status", { status: labels.statuses[to] }) : entry.action;
      }
      case "support_request.assigned": {
        const name = entry.to ? ownerName(entry.to) : null;
        return entry.to ? t("timeline.assigned", { name: name ?? "—" }) : t("timeline.unassigned");
      }
      case "support_request.internal_notes_updated":
        return t("timeline.internalNotes");
      case "support_request.public_note_updated":
        return t("timeline.publicNote");
      case "support_request.follow_up_set":
        return t("timeline.followUp");
      default:
        return entry.action;
    }
  };
  const entries = history.map((entry) => ({
    id: entry.id,
    label: timelineLabel(entry),
    actor: entry.actorName ?? t("timeline.system"),
    at: entry.at.toISOString(),
    atLabel: format.dateTime(entry.at, "adminDateTime"),
  }));
  const moves = nextStatuses(request.status).map((status: SupportStatus) => ({
    value: status,
    label: labels.statuses[status],
  }));
  const ContactIcon = request.contactMethod === "email" ? MailIcon : PhoneIcon;
  const contactHref =
    request.contactMethod === "email"
      ? `mailto:${request.contactValue}`
      : `tel:${request.contactValue}`;

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <Link
        href={{ pathname: "/admin/support", query: listQuery }}
        className="flex min-h-11 w-fit items-center gap-2 rounded-sm text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ArrowLeftIcon aria-hidden className="size-4.5 rtl:-scale-x-100" />
        {t("back")}
      </Link>
      <div className="grid items-start gap-gutter lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-4">
        <div className="flex min-w-0 flex-col gap-gutter lg:gap-4">
          <Card className="gap-4 p-3 lg:p-5">
            <header className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h1 className="font-display text-h1">{labels.kinds[request.kind]}</h1>
                <StatusBadge
                  status={SUPPORT_BADGE[request.status]}
                  label={labels.statuses[request.status]}
                />
              </div>
              <p className="flex flex-wrap gap-x-1.5 text-sm text-muted-foreground">
                <Link
                  href={{
                    pathname: "/admin/organizers/[id]",
                    params: { id: request.organizer.id },
                  }}
                  className="font-semibold underline underline-offset-4"
                  dir="auto"
                >
                  {request.organizer.name}
                </Link>
                <span>
                  · {t("sentOn", { date: format.dateTime(request.createdAt, "cardDate") })}
                </span>
              </p>
            </header>
            {request.message ? (
              <section className="flex flex-col gap-1 rounded-md bg-muted px-3 py-2.5">
                <h2 className="text-xs text-muted-foreground">{t("message")}</h2>
                <p className="text-sm whitespace-pre-line" dir="auto">
                  {request.message}
                </p>
              </section>
            ) : null}
            <dl className="grid gap-2 sm:grid-cols-2">
              <div className="flex flex-col gap-0.5 rounded-md bg-muted px-3 py-2">
                <dt className="text-xs text-muted-foreground">{t("contact")}</dt>
                <dd className="text-sm font-bold">
                  <a
                    href={contactHref}
                    className="inline-flex min-h-11 items-center gap-1.5 underline underline-offset-4"
                    dir="ltr"
                  >
                    <ContactIcon aria-hidden className="size-4 shrink-0" />
                    <span className="wrap-anywhere">{request.contactValue}</span>
                  </a>
                </dd>
              </div>
              {request.preferredTime ? (
                <div className="flex flex-col gap-0.5 rounded-md bg-muted px-3 py-2">
                  <dt className="text-xs text-muted-foreground">{t("preferredTime")}</dt>
                  <dd className="text-sm font-bold" dir="auto">
                    {request.preferredTime}
                  </dd>
                </div>
              ) : null}
            </dl>
          </Card>

          <Card className="gap-4 p-3 lg:p-5">
            <h2 className="text-body font-bold">{t("handling")}</h2>
            <FormMessagesProvider>
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                {moves.length > 0 ? (
                  <SupportStatusForm
                    requestId={request.id}
                    options={moves}
                    labels={{ moveTo: t("moveTo"), move: t("move") }}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">{t("statusFinal")}</p>
                )}
                <SupportAssignForm
                  requestId={request.id}
                  owners={owners.map((owner) => ({ value: owner.id, label: owner.name }))}
                  current={request.assigneeId}
                  labels={{ owner: t("owner"), noOwner: t("noOwner"), assign: t("assign") }}
                />
              </div>
              <SupportNotesForm
                requestId={request.id}
                locale={locale}
                defaults={{
                  internalNotes: request.internalNotes ?? "",
                  publicNote: request.publicNote ?? "",
                  followUpOn: request.followUpOn ?? "",
                }}
                labels={{
                  internalNotes: t("internalNotes"),
                  internalNotesHint: t("internalNotesHint"),
                  publicNote: t("publicNote"),
                  publicNoteHint: t("publicNoteHint"),
                  followUp: t("followUp"),
                  followUpHint: t("followUpHint"),
                  chooseDate: t("chooseDate"),
                  save: t("save"),
                  saved: t("saved"),
                }}
              />
            </FormMessagesProvider>
          </Card>
        </div>

        <div className="flex flex-col gap-gutter lg:gap-4">
          <Card className="gap-2 p-3 lg:p-4" data-testid="support-event">
            <h2 className="text-body font-bold">{t("event")}</h2>
            {event ? (
              <>
                <p className="text-sm font-bold" dir="auto">
                  {event.title}
                </p>
                <p className="text-xs text-muted-foreground">
                  {getAppFormatter({ locale, timeZone: event.timeZone }).dateTime(
                    event.startsAt,
                    "eventCardDate",
                  )}{" "}
                  · {t("registered", { count: event.registeredCount })}
                </p>
                {event.status === "published" ? (
                  <Link
                    href={{ pathname: "/events/[slug]", params: { slug: event.slug } }}
                    className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4"
                  >
                    {t("publicPage")}
                    <ExternalLinkIcon aria-hidden className="size-4" />
                  </Link>
                ) : null}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t("noEvent")}</p>
            )}
          </Card>
          <Card className="gap-3 p-3 lg:p-4" lang={AGENCY_METHOD.lang} data-testid="agency-method">
            <h2 className="text-body font-bold">{t("method")}</h2>
            <ol className="flex flex-col gap-2">
              {AGENCY_METHOD.steps.map((step) => (
                <li key={step.title} className="flex flex-col gap-0.5">
                  <p className="text-sm font-bold">{step.title}</p>
                  <p className="text-sm text-muted-foreground">{step.text}</p>
                </li>
              ))}
            </ol>
            <ul className="flex flex-col gap-1.5 border-t border-border pt-3">
              {AGENCY_METHOD.rates.map((rate) => (
                <li
                  key={rate.kind}
                  className={
                    rate.kind === request.kind
                      ? "text-sm font-bold"
                      : "text-sm text-muted-foreground"
                  }
                >
                  {rate.text}
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">{AGENCY_METHOD.note}</p>
          </Card>
          <Card className="gap-3 p-3 lg:p-4">
            <h2 className="text-body font-bold">{t("history")}</h2>
            <Timeline label={t("history")} empty={t("historyEmpty")} entries={entries} />
          </Card>
        </div>
      </div>
    </div>
  );
}
