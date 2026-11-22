import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { Timeline } from "@/components/admin/timeline";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getDataRequestForAdmin, type AdminDataRequest } from "@/features/privacy/admin-queries";
import {
  CloseDataRequestForm,
  SnapshotCorrectionForm,
  StartDataRequestForm,
} from "@/features/privacy/components/admin-privacy-forms";
import {
  DATA_REQUEST_BADGE,
  getDataRequestLabels,
} from "@/features/privacy/components/privacy-labels";
import { canClose, canStart, dueState } from "@/features/privacy/lib/requests";
import { CORRECTABLE_FIELDS } from "@/features/privacy/schemas";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminPrivacy.detail");
  return { title: t("title") };
}

/**
 * One request: what was asked, the requesting person's own data (opening this page is
 * logged), the handling actions and the history. A correction lists the person's
 * registrations as organizers received them, field by field.
 */
export default async function AdminDataRequestPage({
  params,
}: PageProps<"/[locale]/admin/data-requests/[id]">) {
  const { id } = await params;
  const locale = (await getLocale()) as Locale;
  const data = await getDataRequestForAdmin(id, locale);
  if (!data) notFound();
  const { request, person, registrations, history } = data;
  const t = await getTranslations("adminPrivacy.detail");
  const labels = await getDataRequestLabels();
  const format = getAppFormatter({ locale });
  const state = dueState(request, new Date());
  const fieldLabels = {
    first_name: t("fields.firstName"),
    last_name: t("fields.lastName"),
    email: t("fields.email"),
    phone: t("fields.phone"),
    birth_date: t("fields.birthDate"),
  };
  const channels = {
    account: t("channels.account"),
    email: t("channels.email"),
    phone: t("channels.phone"),
  };

  const timelineLabel = (entry: AdminDataRequest["history"][number]) => {
    switch (entry.action) {
      case "data_request.created":
        return t("timeline.created");
      case "data_request.started":
        return t("timeline.started");
      case "data_request.closed":
        return t("timeline.closed");
      case "data_request.downloaded":
        return t("timeline.downloaded");
      case "data_request.data_viewed":
        return t("timeline.viewed");
      case "data_request.snapshot_corrected":
        return t("timeline.corrected");
      default:
        return entry.action;
    }
  };
  const entries = history.map((entry) => ({
    id: entry.id,
    label: timelineLabel(entry),
    actor: entry.actorRole === "system" ? t("timeline.system") : entry.actorName || "—",
    at: entry.createdAt.toISOString(),
    atLabel: format.dateTime(entry.createdAt, "adminDateTime"),
  }));
  const facts: [string, string][] = person.erased
    ? []
    : [
        [t("fields.email"), person.email],
        [t("fields.firstName"), person.firstName ?? "—"],
        [t("fields.lastName"), person.lastName ?? "—"],
        [t("fields.phone"), person.phone ?? "—"],
        [t("fields.birthDate"), person.birthDate ?? "—"],
        [t("fields.city"), person.city ?? "—"],
      ];
  const counts: [string, number][] = [
    [t("counts.registrations"), person.registrations],
    [t("counts.upcoming"), person.upcomingRegistrations],
    [t("counts.interests"), person.interests],
    [t("counts.organizers"), person.organizers],
    [t("counts.organizerEvents"), person.organizerUpcomingEvents],
  ];

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <Link
        href="/admin/data-requests"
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
                  status={DATA_REQUEST_BADGE[request.status]}
                  label={labels.statuses[request.status]}
                />
              </div>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                <span>
                  {t("received", {
                    date: format.dateTime(request.createdAt, "cardDate"),
                    channel: channels[request.channel],
                  })}
                </span>
                <span>
                  {request.closedAt
                    ? t("closedOn", { date: format.dateTime(request.closedAt, "cardDate") })
                    : t("dueOn", { date: format.dateTime(request.dueAt, "cardDate") })}
                </span>
                {state === "overdue" ? <Badge variant="destructive">{t("overdue")}</Badge> : null}
                {state === "due_soon" ? <Badge variant="warning">{t("dueSoon")}</Badge> : null}
              </p>
            </header>
            {request.manualReview ? (
              <p className="rounded-md bg-brand-sky p-3 text-sm">{t("manualReview")}</p>
            ) : null}
            {request.details ? (
              <section className="flex flex-col gap-1 rounded-md bg-muted px-3 py-2.5">
                <h2 className="text-xs text-muted-foreground">{t("details")}</h2>
                <p className="text-sm whitespace-pre-line" dir="auto">
                  {request.details}
                </p>
              </section>
            ) : null}
            {request.resolutionNote ? (
              <section className="flex flex-col gap-1 rounded-md bg-muted px-3 py-2.5">
                <h2 className="text-xs text-muted-foreground">{t("note")}</h2>
                <p className="text-sm whitespace-pre-line" dir="auto">
                  {request.resolutionNote}
                </p>
              </section>
            ) : null}
          </Card>

          {canClose(request.status) ? (
            <Card className="gap-4 p-3 lg:p-5" data-testid="data-request-handling">
              <h2 className="text-body font-bold">{t("handling")}</h2>
              <FormMessagesProvider>
                {canStart(request.status) ? (
                  <StartDataRequestForm requestId={request.id} label={t("start")} />
                ) : null}
                {request.kind === "deletion" ? (
                  <p className="text-sm text-muted-foreground">{t("closeDeletion")}</p>
                ) : null}
                <CloseDataRequestForm
                  requestId={request.id}
                  destructive={request.kind === "deletion"}
                  labels={{
                    note: t("closeNote"),
                    noteHint: t("closeNoteHint"),
                    submit: request.kind === "deletion" ? t("erase") : t("close"),
                  }}
                />
              </FormMessagesProvider>
            </Card>
          ) : null}

          {registrations.length > 0 ? (
            <Card className="gap-3 p-3 lg:p-5" data-testid="rectification-tool">
              <h2 className="text-body font-bold">{t("correction.title")}</h2>
              <p className="text-sm text-muted-foreground">{t("correction.intro")}</p>
              <FormMessagesProvider>
                <ul className="flex flex-col gap-3">
                  {registrations.map((registration) => {
                    const shared = CORRECTABLE_FIELDS.filter(
                      (field) => field in registration.sharedProfile,
                    );
                    return (
                      <li
                        key={registration.id}
                        className="flex flex-col gap-2 rounded-md bg-muted p-3"
                      >
                        <p className="text-sm font-bold" dir="auto">
                          {registration.title}
                          <span className="ms-2 font-normal text-muted-foreground">
                            {getAppFormatter({
                              locale,
                              timeZone: registration.timeZone,
                            }).dateTime(registration.startsAt, "eventCardDate")}
                          </span>
                        </p>
                        <dl className="grid gap-1 text-sm sm:grid-cols-2">
                          {shared.map((field) => (
                            <div key={field} className="flex gap-2">
                              <dt className="text-muted-foreground">{fieldLabels[field]}</dt>
                              <dd className="font-semibold wrap-anywhere" dir="auto">
                                {registration.sharedProfile[field] || "—"}
                              </dd>
                            </div>
                          ))}
                        </dl>
                        <SnapshotCorrectionForm
                          requestId={request.id}
                          registrationId={registration.id}
                          fields={shared.map((field) => ({
                            value: field,
                            label: fieldLabels[field],
                          }))}
                          labels={{
                            field: t("correction.field"),
                            value: t("correction.value"),
                            submit: t("correction.submit"),
                          }}
                        />
                      </li>
                    );
                  })}
                </ul>
              </FormMessagesProvider>
            </Card>
          ) : null}
        </div>

        <div className="flex flex-col gap-gutter lg:gap-4">
          <Card className="gap-2 p-3 lg:p-4" data-testid="data-request-person">
            <h2 className="text-body font-bold">{t("person")}</h2>
            <p className="text-xs text-muted-foreground">{t("personNote")}</p>
            {person.erased ? (
              <p className="text-sm font-semibold">{t("erased")}</p>
            ) : (
              <dl className="flex flex-col gap-1.5">
                {facts.map(([label, value]) => (
                  <div key={label} className="flex flex-col">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="text-sm font-semibold wrap-anywhere" dir="auto">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            <dl className="mt-2 grid grid-cols-2 gap-2 border-t border-border pt-3">
              {counts.map(([label, value]) => (
                <div key={label} className="flex flex-col">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="text-sm font-bold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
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
