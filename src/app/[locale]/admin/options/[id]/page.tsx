import { TZDate } from "@date-fns/tz";
import { format as formatDate } from "date-fns";
import { ArrowLeftIcon, ExternalLinkIcon, FileTextIcon, InfoIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { Timeline } from "@/components/admin/timeline";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { MediaMessagesProvider } from "@/components/media/media-messages-provider";
import { StatusBadge } from "@/components/status-badge";
import { Card } from "@/components/ui/card";
import { AdminOptionDecisionForm } from "@/features/options/components/admin-option-decision-form";
import { getOptionLabels, OPTION_BADGE } from "@/features/options/components/option-labels";
import { PaymentForm } from "@/features/options/components/payment-form";
import { QuoteForm } from "@/features/options/components/quote-form";
import { isQuoteValid } from "@/features/options/lib/quote";
import { availableActions } from "@/features/options/lib/status";
import { getOptionRequestForAdmin } from "@/features/options/queries";
import { DEFAULT_TIME_ZONE, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminOptions.detail");
  return { title: t("title") };
}

/**
 * One option request: the event and organizer, the quote and payment, the history,
 * and the step that is the administrator's to take now.
 */
export default async function AdminOptionRequestPage({
  params,
}: PageProps<"/[locale]/admin/options/[id]">) {
  const { id } = await params;
  const locale = (await getLocale()) as Locale;
  const data = await getOptionRequestForAdmin(id, locale);
  if (!data) notFound();
  const { request, history, now } = data;
  const t = await getTranslations("adminOptions.detail");
  const labels = await getOptionLabels(locale);
  const actions = availableActions(request.status, "admin");
  const { event, organizer } = request;
  const decisionLabels = {
    reason: t("reason"),
    reasonPlaceholder: t("reasonPlaceholder"),
    pending: t("pending"),
    done: t("done"),
  };
  const choices = [
    ...(actions.includes("activate")
      ? [{ value: "activate", label: t("activate"), tone: "approve" as const }]
      : []),
    ...(actions.includes("deactivate")
      ? [{ value: "deactivate", label: t("deactivate"), tone: "reject" as const }]
      : []),
    ...(actions.includes("cancel")
      ? [{ value: "cancel", label: t("cancel"), tone: "reject" as const }]
      : []),
  ];
  const quoteLabels = {
    amount: t("quote.amount"),
    amountHint: t("quote.amountHint"),
    currency: t("quote.currency"),
    validUntil: t("quote.validUntil"),
    validUntilHint: t("quote.validUntilHint"),
    chooseDate: t("chooseDate"),
    note: t("quote.note"),
    submit: request.status === "quoted" ? t("quote.resend") : t("quote.submit"),
    sending: t("quote.sending"),
    done: t("quote.done"),
  };
  const today = formatDate(new TZDate(now, DEFAULT_TIME_ZONE), "yyyy-MM-dd");
  const facts = [
    request.quoteAmount !== null && request.quoteCurrency
      ? {
          label: t("facts.quote"),
          value: labels.amount(request.quoteAmount, request.quoteCurrency),
          ltr: true,
        }
      : null,
    request.quoteValidUntil
      ? {
          label: t("facts.validUntil"),
          value: isQuoteValid(request.quoteValidUntil, now)
            ? labels.day(request.quoteValidUntil)
            : t("facts.expired", { date: labels.day(request.quoteValidUntil) }),
          ltr: false,
        }
      : null,
    request.paymentDate
      ? { label: t("facts.paid"), value: labels.day(request.paymentDate), ltr: false }
      : null,
    request.paymentMethod
      ? { label: t("facts.method"), value: request.paymentMethod, ltr: false }
      : null,
    request.invoiceNumber
      ? { label: t("facts.invoice"), value: request.invoiceNumber, ltr: true }
      : null,
  ].filter((fact) => fact !== null);

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <Link
        href="/admin/options"
        className="flex min-h-11 w-fit items-center gap-2 rounded-sm text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ArrowLeftIcon aria-hidden className="size-4.5 rtl:-scale-x-100" />
        {t("back")}
      </Link>
      <div className="grid items-start gap-gutter lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-4">
        <Card className="gap-4 p-3 lg:p-5">
          <header className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h1 className="font-display text-h1">{labels.names[request.option]}</h1>
              <StatusBadge
                status={OPTION_BADGE[request.status]}
                label={labels.statuses[request.status]}
              />
            </div>
            <p className="flex flex-wrap gap-x-1.5 text-sm text-muted-foreground">
              <bdi className="wrap-anywhere">{event.title}</bdi>
              <span className="min-w-0 wrap-anywhere">
                · <bdi>{organizer.name}</bdi>
              </span>
            </p>
          </header>
          {request.requestNote ? (
            <section className="flex flex-col gap-1 rounded-md bg-muted px-3 py-2.5">
              <h2 className="text-xs text-muted-foreground">{t("requestNote")}</h2>
              <p className="text-sm whitespace-pre-line" dir="auto">
                {request.requestNote}
              </p>
            </section>
          ) : null}
          {facts.length > 0 ? (
            <dl className="grid grid-cols-2 gap-2">
              {facts.map((fact) => (
                <div
                  key={fact.label}
                  className="flex flex-col gap-0.5 rounded-md bg-muted px-3 py-2"
                >
                  <dt className="text-xs text-muted-foreground">{fact.label}</dt>
                  <dd className="text-sm font-bold" dir={fact.ltr ? "ltr" : "auto"}>
                    {fact.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          {request.hasInvoiceFile ? (
            <a
              href={`/api/option-invoices/${request.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center gap-2 rounded-md bg-muted px-3 text-sm font-semibold"
            >
              <FileTextIcon aria-hidden className="size-4.5 shrink-0" />
              <span className="flex-1">{t("invoiceFile")}</span>
              <span className="underline underline-offset-4">{t("openInvoice")}</span>
              <span className="sr-only">{t("newTab")}</span>
            </a>
          ) : null}
          {request.closingReason ? (
            <section className="flex flex-col gap-1 rounded-md bg-muted px-3 py-2.5">
              <h2 className="text-xs text-muted-foreground">{t("reasonGiven")}</h2>
              <p className="text-sm font-semibold whitespace-pre-line" dir="auto">
                {request.closingReason}
              </p>
            </section>
          ) : null}

          <FormMessagesProvider>
            {actions.includes("quote") ? (
              <section className="flex flex-col gap-2">
                <h2 className="text-body font-bold">
                  {request.status === "quoted" ? t("quote.titleAgain") : t("quote.title")}
                </h2>
                {request.status === "quoted" ? (
                  <p className="text-sm text-muted-foreground">{t("waitingOrganizer")}</p>
                ) : null}
                <QuoteForm requestId={request.id} locale={locale} labels={quoteLabels} />
              </section>
            ) : null}
            {actions.includes("record_payment") ? (
              <section className="flex flex-col gap-2">
                <h2 className="text-body font-bold">{t("payment.title")}</h2>
                <MediaMessagesProvider>
                  <PaymentForm
                    requestId={request.id}
                    today={today}
                    locale={locale}
                    labels={{
                      paymentDate: t("payment.date"),
                      chooseDate: t("chooseDate"),
                      method: t("payment.method"),
                      methodHint: t("payment.methodHint"),
                      invoiceNumber: t("payment.invoiceNumber"),
                      invoiceNumberHint: t("payment.invoiceNumberHint"),
                      invoiceFile: t("payment.invoiceFile"),
                      invoiceFileHint: t("payment.invoiceFileHint"),
                      activate: t("payment.activate"),
                      activateHint:
                        request.option === "qr_scan"
                          ? t("payment.activateQrHint")
                          : t("payment.activateCardHint"),
                      submit: t("payment.submit"),
                      sending: t("payment.sending"),
                      done: t("payment.done"),
                    }}
                  />
                </MediaMessagesProvider>
              </section>
            ) : null}
            {choices.length > 0 ? (
              <section className="flex flex-col gap-2">
                <h2 className="text-body font-bold">{t("decision")}</h2>
                {actions.includes("activate") || actions.includes("deactivate") ? (
                  <p className="flex items-start gap-2 rounded-md bg-brand-sky px-3 py-2.5 text-sm font-medium">
                    <InfoIcon aria-hidden className="mt-0.5 size-4.5 shrink-0" />
                    {request.option === "qr_scan" ? t("effectQr") : t("effectCard")}
                  </p>
                ) : null}
                <AdminOptionDecisionForm
                  requestId={request.id}
                  choices={choices}
                  labels={decisionLabels}
                />
              </section>
            ) : null}
          </FormMessagesProvider>
        </Card>

        <div className="flex flex-col gap-gutter lg:gap-4">
          <Card className="gap-2 p-3 lg:p-4">
            <h2 className="text-body font-bold">{t("event")}</h2>
            <p className="text-sm font-bold" dir="auto">
              {event.title}
            </p>
            <p className="text-xs text-muted-foreground">
              {getAppFormatter({ locale, timeZone: event.timezone }).dateTime(
                event.startsAt,
                "eventCardDate",
              )}{" "}
              · {t("registered", { count: event.registeredCount })}
            </p>
            <Link
              href={{ pathname: "/admin/organizers/[id]", params: { id: organizer.id } }}
              className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
              dir="auto"
            >
              {organizer.name}
            </Link>
            {event.status === "published" ? (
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
              entries={labels.timeline(history, "admin")}
            />
          </Card>
        </div>
      </div>
    </div>
  );
}
