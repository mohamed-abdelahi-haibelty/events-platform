import { TZDate } from "@date-fns/tz";
import { addDays, differenceInCalendarDays, format as formatDate } from "date-fns";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ChevronDownIcon,
  ExternalLinkIcon,
  FileTextIcon,
  InfoIcon,
  MailIcon,
  MessageCircleIcon,
  PhoneIcon,
  TriangleAlertIcon,
} from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { z } from "zod";

import { whatsappHref } from "@/components/admin/call-links";
import { CopyButton } from "@/components/admin/copy-button";
import { OutcomeNotice } from "@/components/admin/outcome-notice";
import { Timeline } from "@/components/admin/timeline";
import { getWaitLabels } from "@/components/admin/wait-labels";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { MediaMessagesProvider } from "@/components/media/media-messages-provider";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { getAdminOptionLabels } from "@/features/options/components/admin-option-labels";
import { AdminOptionDecisionForm } from "@/features/options/components/admin-option-decision-form";
import { CallLogForm } from "@/features/options/components/call-log-form";
import { getOptionLabels, OPTION_BADGE } from "@/features/options/components/option-labels";
import {
  OptionDealForm,
  type DealFormLabels,
} from "@/features/options/components/option-deal-form";
import { CALL_OUTCOMES, callState } from "@/features/options/lib/calls";
import {
  OPTION_OUTCOMES,
  outcomeHolds,
  queueParamsSchema,
  queueQuery,
  type OptionOutcome,
} from "@/features/options/lib/queue-link";
import { availableActions, isPendingStatus } from "@/features/options/lib/status";
import { getOptionRequestForAdmin, getOptionRequestTitle } from "@/features/options/queries";
import { formatPhoneForDisplay } from "@/features/profile/lib/phone";
import { agencyToday } from "@/lib/agency-day";
import { DEFAULT_TIME_ZONE, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

type Props = PageProps<"/[locale]/admin/options/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("adminOptions.detail");
  const request = await getOptionRequestTitle(id, locale);
  if (!request) return { title: t("title") };
  const labels = await getOptionLabels(locale);
  return {
    title: t("pageTitle", { option: labels.names[request.option], event: request.eventTitle }),
  };
}

const LINK =
  "rounded-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
const CONTACT_BUTTON =
  "h-11 flex-auto gap-1.5 px-1.5 font-sans text-sm font-bold sm:flex-none sm:px-5";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-md bg-muted px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-bold wrap-anywhere">
        <bdi>{children}</bdi>
      </dd>
    </div>
  );
}

/** A secondary task of the page, closed until it is needed. */
function Fold({
  title,
  open = false,
  children,
}: {
  title: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="group/fold rounded-lg border border-border">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-4 text-sm font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDownIcon
          aria-hidden
          className="size-4.5 transition-transform group-open/fold:rotate-180"
        />
      </summary>
      <div className="flex flex-col gap-3 px-4 pt-1 pb-4">{children}</div>
    </details>
  );
}

/**
 * One option request, in the order the work happens: who to call, what came of the call,
 * then activation once the price is agreed, or closing without a deal. Once active, the
 * deal can be completed and the option switched off; a closed request says how it ended.
 */
export default async function AdminOptionRequestPage({ params, searchParams }: Props) {
  const { id } = await params;
  const query = await searchParams;
  const listQuery = queueQuery(queueParamsSchema.parse(query));
  const asked = z.enum(OPTION_OUTCOMES).safeParse(query.done);
  const locale = (await getLocale()) as Locale;
  const data = await getOptionRequestForAdmin(id, locale);
  if (!data) notFound();
  const { request, history, calls, other, lastDeal, now } = data;
  const { event, organizer } = request;
  const t = await getTranslations("adminOptions.detail");
  const [labels, adminLabels, wait] = await Promise.all([
    getOptionLabels(locale),
    getAdminOptionLabels(),
    getWaitLabels(locale),
  ]);
  const format = getAppFormatter({ locale });
  const day = (date: Date) => format.dateTime(date, "eventCardDate");
  const today = agencyToday();
  const tomorrow = formatDate(addDays(new TZDate(now, DEFAULT_TIME_ZONE), 1), "yyyy-MM-dd");
  const actions = availableActions(request.status, "admin");
  const pending = actions.includes("activate");
  const active = request.status === "active";
  const name = labels.names[request.option];
  const outcome = asked.success && outcomeHolds(asked.data, request.status) ? asked.data : null;
  const otherWaits = other !== null && isPendingStatus(other.status);
  const amount =
    request.quoteAmount !== null && request.quoteCurrency
      ? labels.amount(request.quoteAmount, request.quoteCurrency)
      : null;
  const state = callState(
    {
      requestedAt: request.createdAt,
      lastCallAt: request.lastCallAt,
      followUpOn: request.followUpOn,
    },
    now,
    today,
  );
  const askedDays = differenceInCalendarDays(
    new TZDate(now, DEFAULT_TIME_ZONE),
    new TZDate(request.createdAt, DEFAULT_TIME_ZONE),
  );
  const phone = request.callbackPhone;
  const lastCall = calls.find((call) => call.outcome !== "note");
  const over = event.endsAt < now;
  const cancelled = event.status === "cancelled";
  const warning = cancelled
    ? t("warningCancelled")
    : over
      ? t("warningOver")
      : event.status !== "published"
        ? t("warningNotPublished")
        : null;
  const outcomes: Record<OptionOutcome, string> = {
    activated: t("outcome.activated"),
    deal: t("outcome.deal"),
    called: t("outcome.called"),
    closed: t("outcome.closed"),
    deactivated: t("outcome.deactivated"),
  };
  const optionLink = (requestId: string) => ({
    pathname: "/admin/options/[id]" as const,
    params: { id: requestId },
    query: listQuery,
  });

  const dealLabels = (mode: "activate" | "update"): DealFormLabels => ({
    amount: t("activate.amount"),
    amountHint: t("activate.amountHint"),
    amountRead: t("activate.amountRead"),
    currency: t("activate.currency"),
    more: t("activate.more"),
    date: t("activate.date"),
    today: t("activate.today"),
    chooseDate: t("chooseDate"),
    method: t("activate.method"),
    methods: Object.entries(adminLabels.methods).map(([value, label]) => ({ value, label })),
    methodOther: t("activate.methodOther"),
    methodHint: t("activate.methodHint"),
    invoiceNumber: t("activate.invoiceNumber"),
    invoiceNumberHint: t("activate.invoiceNumberHint"),
    invoiceFile: t("activate.invoiceFile"),
    invoiceFileHint: t("activate.invoiceFileHint"),
    invoiceKept: t("activate.invoiceKept"),
    submit: mode === "activate" ? t("activate.submit") : t("deal.save"),
    sending: mode === "activate" ? t("activate.sending") : t("pending"),
    unsaved: t("unsaved"),
    ...(mode === "activate" ? { notice: t("activate.notice") } : {}),
  });
  const dealForm = (mode: "activate" | "update") => (
    <MediaMessagesProvider>
      <OptionDealForm
        // Another state is another form: nothing typed for one step stays for the next.
        key={`${request.status}-${request.updatedAt.getTime()}`}
        mode={mode}
        requestId={request.id}
        locale={locale}
        today={today}
        listQuery={listQuery}
        defaults={{
          amount: request.quoteAmount,
          currency: request.quoteCurrency,
          paymentDate: request.paymentDate,
          method: request.paymentMethod,
          invoiceNumber: request.invoiceNumber,
          hasInvoiceFile: request.hasInvoiceFile,
        }}
        labels={dealLabels(mode)}
      />
    </MediaMessagesProvider>
  );
  const decisionLabels = {
    reason: t("reason"),
    reasonPlaceholder: t("reasonPlaceholder"),
    reasonHint: t("reasonHint"),
    reasonMissing: t("reasonMissing"),
    back: t("backStep"),
    pending: t("pending"),
    done: "",
  };
  const facts = (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {amount ? <Fact label={t("facts.quote")}>{amount}</Fact> : null}
      {request.paymentDate ? (
        <Fact label={t("facts.paid")}>{labels.day(request.paymentDate)}</Fact>
      ) : null}
      {request.paymentMethod ? (
        <Fact label={t("facts.method")}>{adminLabels.method(request.paymentMethod)}</Fact>
      ) : null}
      {request.invoiceNumber ? (
        <Fact label={t("facts.invoice")}>{request.invoiceNumber}</Fact>
      ) : null}
    </dl>
  );
  const hasFacts =
    amount !== null ||
    request.paymentDate !== null ||
    request.paymentMethod !== null ||
    request.invoiceNumber !== null;
  const invoiceLink = request.hasInvoiceFile ? (
    <a
      href={`/api/option-invoices/${request.id}`}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-11 items-center gap-2 rounded-md bg-muted px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <FileTextIcon aria-hidden className="size-4.5 shrink-0" />
      <span className="flex-1">{t("invoiceFile")}</span>
      <span className="underline underline-offset-4">{t("openInvoice")}</span>
      <span className="sr-only">{t("newTab")}</span>
    </a>
  ) : null;
  // The request note and the closing reason are on the page already: once is enough.
  const shown = new Set([request.requestNote, request.closingReason]);
  const entries = labels
    .timeline(history, "admin")
    .map((entry) => (shown.has(entry.reason) ? { ...entry, reason: null } : entry));
  const [last] = history;

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <Link
        href={{ pathname: "/admin/options", query: listQuery }}
        className="flex min-h-11 w-fit items-center gap-2 rounded-sm text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ArrowLeftIcon aria-hidden className="size-4.5 rtl:-scale-x-100" />
        {t("back")}
      </Link>
      {outcome ? (
        <OutcomeNotice
          key={`${outcome}-${request.updatedAt.getTime()}`}
          message={outcomes[outcome]}
        >
          <Link
            href={
              otherWaits && outcome !== "called"
                ? optionLink(other.id)
                : data.next
                  ? optionLink(data.next)
                  : "/admin/options"
            }
            className={cn(LINK, "inline-flex min-h-11 items-center gap-1.5 text-sm font-bold")}
          >
            {otherWaits && outcome !== "called"
              ? t("outcome.nextOption", { option: labels.names[other.option] })
              : data.next
                ? t("outcome.next")
                : t("outcome.none")}
            <ArrowRightIcon aria-hidden className="size-4 rtl:-scale-x-100" />
          </Link>
        </OutcomeNotice>
      ) : null}
      <div className="grid items-start gap-gutter lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-4">
        <Card className="gap-4 p-3 lg:p-5">
          <header className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h1 className="font-display text-h1">{name}</h1>
              <StatusBadge
                status={OPTION_BADGE[request.status]}
                label={labels.statuses[request.status]}
              />
            </div>
            <p className="text-sm text-muted-foreground">
              {event.status === "draft" ? (
                <bdi className="wrap-anywhere">{event.title}</bdi>
              ) : (
                <Link
                  href={{ pathname: "/admin/moderation/[id]", params: { id: event.id } }}
                  className={cn(LINK, "font-semibold wrap-anywhere text-foreground")}
                >
                  <bdi>{event.title}</bdi>
                </Link>
              )}
              {" · "}
              <Link
                href={{ pathname: "/admin/organizers/[id]", params: { id: organizer.id } }}
                className={cn(LINK, "font-semibold wrap-anywhere text-foreground")}
              >
                <bdi>{organizer.name}</bdi>
              </Link>
            </p>
            <p className="text-sm font-semibold">{wait.event(event, now)}</p>
          </header>

          <section
            aria-labelledby="contact"
            data-testid="callback"
            className={cn(
              "flex flex-col gap-3 rounded-lg p-4",
              pending ? "bg-brand-lime" : "bg-muted",
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="contact" className="text-small font-bold">
                {!pending
                  ? t("contact")
                  : askedDays > 0
                    ? t("askedDays", { count: askedDays })
                    : t("askedToday")}
              </h2>
              {pending && state === "late" ? <Badge variant="warning">{wait.late}</Badge> : null}
            </div>
            <div className="flex flex-col gap-0.5">
              <p className="font-display text-h2">
                <bdi>{organizer.contactName ?? organizer.name}</bdi>
              </p>
              {phone ? (
                <p className="flex items-center gap-1">
                  <bdi dir="ltr" className="text-h3 font-bold tabular-nums">
                    {formatPhoneForDisplay(phone)}
                  </bdi>
                  <CopyButton value={phone} label={t("copy")} copiedLabel={t("copied")} small />
                </p>
              ) : (
                <p className="text-sm">{t("noPhone")}</p>
              )}
            </div>
            <div className="flex gap-2">
              {phone ? (
                <>
                  <a
                    href={`tel:${phone}`}
                    className={cn(
                      buttonVariants({ variant: pending ? "default" : "ghost" }),
                      CONTACT_BUTTON,
                      !pending && "bg-card",
                    )}
                  >
                    <PhoneIcon aria-hidden />
                    {t("call")}
                  </a>
                  <a
                    href={whatsappHref(phone)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(buttonVariants({ variant: "ghost" }), CONTACT_BUTTON, "bg-card")}
                  >
                    <MessageCircleIcon aria-hidden />
                    {t("whatsapp")}
                    <span className="sr-only">{t("newTab")}</span>
                  </a>
                </>
              ) : null}
              <a
                href={`mailto:${request.requesterEmail}`}
                className={cn(buttonVariants({ variant: "ghost" }), CONTACT_BUTTON, "bg-card")}
              >
                <MailIcon aria-hidden />
                {t("email")}
              </a>
            </div>
            {pending && (lastCall || request.followUpOn) ? (
              <div className="flex flex-col gap-0.5 text-sm font-semibold">
                {lastCall ? (
                  <p>
                    {t("lastCall", {
                      outcome: adminLabels.outcomes[lastCall.outcome],
                      name: lastCall.authorName,
                      date: day(lastCall.at),
                    })}
                  </p>
                ) : null}
                {request.followUpOn ? (
                  <p>
                    {state === "due"
                      ? t("followUpDue", { date: wait.day(request.followUpOn) })
                      : t("followUp", { date: wait.day(request.followUpOn) })}
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>

          {request.requestNote ? (
            <section className="flex flex-col gap-1 rounded-md bg-muted px-3 py-2.5">
              <h2 className="text-xs text-muted-foreground">{t("requestNote")}</h2>
              <p className="text-sm whitespace-pre-line" dir="auto">
                {request.requestNote}
              </p>
            </section>
          ) : null}

          <FormMessagesProvider>
            {pending ? (
              <>
                <Fold title={t("callLog.open")}>
                  <CallLogForm
                    key={request.lastCallAt?.getTime() ?? 0}
                    requestId={request.id}
                    locale={locale}
                    today={today}
                    tomorrow={tomorrow}
                    listQuery={listQuery}
                    outcomes={CALL_OUTCOMES.map((value) => ({
                      value,
                      label: adminLabels.outcomes[value],
                    }))}
                    labels={{
                      outcome: t("callLog.outcome"),
                      note: t("callLog.note"),
                      noteHint: t("callLog.noteHint"),
                      followUp: t("callLog.followUp"),
                      tomorrow: t("callLog.tomorrow"),
                      chooseDate: t("chooseDate"),
                      submit: t("callLog.submit"),
                      sending: t("pending"),
                      unsaved: t("unsaved"),
                    }}
                  />
                </Fold>
                <section aria-labelledby="activate" className="flex flex-col gap-3">
                  <h2 id="activate" className="text-body font-bold">
                    {t("activate.title")}
                  </h2>
                  {warning ? (
                    <p className="flex items-start gap-2 rounded-md px-3 py-2.5 text-sm font-semibold shadow-[inset_0_0_0_1.5px_var(--warning)]">
                      <TriangleAlertIcon
                        aria-hidden
                        className="mt-0.5 size-4.5 shrink-0 text-warning"
                      />
                      {warning}
                    </p>
                  ) : null}
                  <p className="flex items-start gap-2 rounded-md bg-brand-sky px-3 py-2.5 text-sm font-medium">
                    <InfoIcon aria-hidden className="mt-0.5 size-4.5 shrink-0" />
                    {request.option === "qr_scan" ? t("effect.qrOn") : t("effect.cardOn")}
                  </p>
                  {invoiceLink}
                  {dealForm("activate")}
                </section>
                <Fold title={t("refuse.title")}>
                  <p className="text-sm text-muted-foreground">{t("refuse.intro")}</p>
                  <AdminOptionDecisionForm
                    requestId={request.id}
                    listQuery={listQuery}
                    labels={decisionLabels}
                    choice={{
                      value: "cancel",
                      label: t("cancel"),
                      tone: "reject",
                      quiet: true,
                      confirm: {
                        title: t("refuse.confirm", { option: name, event: event.title }),
                        consequence: t("refuse.consequence"),
                      },
                    }}
                  />
                </Fold>
              </>
            ) : null}

            {active ? (
              <>
                <section aria-labelledby="deal" className="flex flex-col gap-3">
                  <h2 id="deal" className="text-body font-bold">
                    {t("deal.title")}
                  </h2>
                  <p className="text-sm">
                    {request.activatedAt
                      ? t("deal.activatedOn", { date: day(request.activatedAt) })
                      : null}
                    {amount ? null : ` · ${t("deal.none")}`}
                  </p>
                  {hasFacts ? facts : null}
                  {invoiceLink}
                  <p className="flex items-start gap-2 rounded-md bg-brand-sky px-3 py-2.5 text-sm font-medium">
                    <InfoIcon aria-hidden className="mt-0.5 size-4.5 shrink-0" />
                    <span>
                      {request.option === "qr_scan"
                        ? t("deal.agents", { count: data.scanAgents })
                        : event.hasTemplate
                          ? t("deal.template")
                          : t("deal.noTemplate")}{" "}
                      {request.option === "custom_card" ? (
                        <Link href="/admin/templates" className={cn(LINK, "font-bold")}>
                          {t("deal.templates")}
                        </Link>
                      ) : null}
                    </span>
                  </p>
                </section>
                <Fold title={hasFacts ? t("deal.edit") : t("deal.complete")}>
                  {dealForm("update")}
                </Fold>
                <Fold title={t("stop.title")}>
                  <p className="text-sm text-muted-foreground">{t("stop.intro")}</p>
                  <AdminOptionDecisionForm
                    requestId={request.id}
                    listQuery={listQuery}
                    labels={decisionLabels}
                    choice={{
                      value: "deactivate",
                      label: t("deactivate"),
                      tone: "reject",
                      quiet: true,
                      confirm: {
                        title: t("stop.confirm", { option: name, event: event.title }),
                        consequence:
                          request.option === "qr_scan"
                            ? t("effect.qrOff", { count: event.registeredCount })
                            : t("effect.cardOff", { count: event.registeredCount }),
                      },
                    }}
                  />
                </Fold>
              </>
            ) : null}
          </FormMessagesProvider>

          {!pending && !active ? (
            <section className="flex flex-col gap-3" data-testid="closed">
              {request.closingReason ? (
                <div className="flex flex-col gap-1 rounded-md bg-muted px-3 py-2.5">
                  <h2 className="text-xs text-muted-foreground">{t("reasonGiven")}</h2>
                  <p className="text-sm font-semibold whitespace-pre-line" dir="auto">
                    {request.closingReason}
                  </p>
                </div>
              ) : null}
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {last ? <Fact label={t("closedBox.by")}>{last.actorName}</Fact> : null}
                {request.closedAt ? (
                  <>
                    <Fact label={t("closedBox.on")}>{day(request.closedAt)}</Fact>
                    <Fact label={t("closedBox.lasted")}>
                      {t("closedBox.lastedDays", {
                        count: differenceInCalendarDays(request.closedAt, request.createdAt),
                      })}
                    </Fact>
                  </>
                ) : null}
              </dl>
              {hasFacts ? facts : null}
              {invoiceLink}
              <p className="flex items-start gap-2 rounded-md bg-brand-sky px-3 py-2.5 text-sm font-medium">
                <InfoIcon aria-hidden className="mt-0.5 size-4.5 shrink-0" />
                {t("closedBox.again")}
              </p>
            </section>
          ) : null}
        </Card>

        <div className="flex flex-col gap-gutter lg:gap-4">
          <Card className="gap-3 p-3 lg:p-4">
            <h2 className="text-body font-bold">{t("event")}</h2>
            <p className="text-sm">
              {t("registered", { count: event.registeredCount })}
              {event.capacity !== null ? ` / ${t("capacity", { capacity: event.capacity })}` : null}
            </p>
            {event.status === "published" ? (
              <Link
                href={{ pathname: "/events/[slug]", params: { slug: event.slug } }}
                className={cn(
                  LINK,
                  "inline-flex min-h-11 w-fit items-center gap-1 text-sm font-semibold",
                )}
              >
                {t("publicPage")}
                <ExternalLinkIcon aria-hidden className="size-4" />
              </Link>
            ) : null}
            {other ? (
              <div className="flex flex-col gap-1.5 border-t border-border pt-3">
                <h3 className="text-xs text-muted-foreground">{t("other")}</h3>
                <p className="flex flex-wrap items-center gap-2">
                  <Link href={optionLink(other.id)} className={cn(LINK, "text-sm font-bold")}>
                    {labels.names[other.option]}
                  </Link>
                  <StatusBadge
                    status={OPTION_BADGE[other.status]}
                    label={labels.statuses[other.status]}
                  />
                </p>
                {pending && otherWaits ? <p className="text-sm">{t("otherPending")}</p> : null}
              </div>
            ) : null}
            {pending && lastDeal?.amount && lastDeal.currency && lastDeal.at ? (
              <div className="flex flex-col gap-1 border-t border-border pt-3">
                <h3 className="text-xs text-muted-foreground">{t("lastDeal")}</h3>
                <p className="text-sm font-semibold">
                  <bdi>{labels.amount(lastDeal.amount, lastDeal.currency)}</bdi>
                  {" · "}
                  {labels.names[lastDeal.option]}
                  {" · "}
                  {day(lastDeal.at)}
                </p>
              </div>
            ) : null}
          </Card>
          {pending || calls.length > 0 ? (
            <Card className="gap-3 p-3 lg:p-4" data-testid="calls">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-body font-bold">{t("callLog.title")}</h2>
                <p className="text-xs text-muted-foreground">{t("callLog.privacy")}</p>
              </div>
              <Timeline
                label={t("callLog.title")}
                empty={t("callLog.empty")}
                entries={calls.map((call) => ({
                  id: call.id,
                  label: adminLabels.outcomes[call.outcome],
                  actor: call.authorName,
                  at: call.at.toISOString(),
                  atLabel: format.dateTime(call.at, "adminDateTime"),
                  reason:
                    [
                      call.note,
                      call.followUpOn
                        ? t("callLog.again", { date: wait.day(call.followUpOn) })
                        : null,
                    ]
                      .filter(Boolean)
                      .join("\n") || null,
                }))}
              />
            </Card>
          ) : null}
          <Card className="gap-3 p-3 lg:p-4">
            <h2 className="text-body font-bold">{t("history")}</h2>
            <Timeline label={t("history")} empty={t("historyEmpty")} entries={entries} />
          </Card>
        </div>
      </div>
    </div>
  );
}
