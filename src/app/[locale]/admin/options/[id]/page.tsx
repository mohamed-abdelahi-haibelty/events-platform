import {
  ArrowLeftIcon,
  ExternalLinkIcon,
  FileTextIcon,
  InfoIcon,
  MailIcon,
  MessageCircleIcon,
  PhoneIcon,
} from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { Timeline } from "@/components/admin/timeline";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { MediaMessagesProvider } from "@/components/media/media-messages-provider";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { ActivateOptionForm } from "@/features/options/components/activate-option-form";
import { AdminOptionDecisionForm } from "@/features/options/components/admin-option-decision-form";
import { getOptionLabels, OPTION_BADGE } from "@/features/options/components/option-labels";
import { availableActions } from "@/features/options/lib/status";
import { getOptionRequestForAdmin } from "@/features/options/queries";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminOptions.detail");
  return { title: t("title") };
}

const CONTACT_BUTTON = "h-11 bg-card px-4";

/**
 * One option request: who to call back and on which number, the event's facts, then
 * activation once the price is agreed (the deal recorded when there is one), or closing
 * it without a deal. An active option can be deactivated, with a reason.
 */
export default async function AdminOptionRequestPage({
  params,
}: PageProps<"/[locale]/admin/options/[id]">) {
  const { id } = await params;
  const locale = (await getLocale()) as Locale;
  const data = await getOptionRequestForAdmin(id, locale);
  if (!data) notFound();
  const { request, history } = data;
  const t = await getTranslations("adminOptions.detail");
  const labels = await getOptionLabels(locale);
  const actions = availableActions(request.status, "admin");
  const { event, organizer } = request;
  const pending = actions.includes("activate");
  const choices = [
    ...(actions.includes("deactivate")
      ? [{ value: "deactivate", label: t("deactivate"), tone: "reject" as const }]
      : []),
    ...(actions.includes("cancel")
      ? [{ value: "cancel", label: t("cancel"), tone: "reject" as const }]
      : []),
  ];
  const facts = [
    request.quoteAmount !== null && request.quoteCurrency
      ? {
          label: t("facts.quote"),
          value: labels.amount(request.quoteAmount, request.quoteCurrency),
          ltr: true,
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
  const phone = request.callbackPhone;
  const format = getAppFormatter({ locale, timeZone: event.timezone });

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

          {pending ? (
            <section
              aria-labelledby="contact"
              data-testid="callback"
              className="flex flex-col gap-3 rounded-lg bg-brand-lime p-4"
            >
              <h2 id="contact" className="text-small font-bold">
                {t("contact")}
              </h2>
              <p className="flex flex-col gap-0.5">
                <bdi className="font-display text-h2">
                  {organizer.contactName ?? organizer.name}
                </bdi>
                {phone ? (
                  <span dir="ltr" className="w-fit text-h3 font-bold tabular-nums">
                    {phone}
                  </span>
                ) : (
                  <span className="text-sm">{t("noPhone")}</span>
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                {phone ? (
                  <>
                    <a
                      href={`tel:${phone}`}
                      className={cn(buttonVariants({ variant: "default" }), "h-11 px-4")}
                    >
                      <PhoneIcon aria-hidden />
                      {t("call")}
                    </a>
                    <a
                      href={`https://wa.me/${phone.replace(/\D/g, "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(buttonVariants({ variant: "ghost" }), CONTACT_BUTTON)}
                    >
                      <MessageCircleIcon aria-hidden />
                      {t("whatsapp")}
                      <span className="sr-only">{t("newTab")}</span>
                    </a>
                  </>
                ) : null}
                <a
                  href={`mailto:${request.requesterEmail}`}
                  className={cn(buttonVariants({ variant: "ghost" }), CONTACT_BUTTON)}
                >
                  <MailIcon aria-hidden />
                  {t("email")}
                </a>
              </div>
            </section>
          ) : null}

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
            {pending ? (
              <section className="flex flex-col gap-2">
                <h2 className="text-body font-bold">{t("activate.title")}</h2>
                <p className="text-sm text-muted-foreground">{t("activate.intro")}</p>
                <p className="flex items-start gap-2 rounded-md bg-brand-sky px-3 py-2.5 text-sm font-medium">
                  <InfoIcon aria-hidden className="mt-0.5 size-4.5 shrink-0" />
                  {request.option === "qr_scan" ? t("effectQr") : t("effectCard")}
                </p>
                <MediaMessagesProvider>
                  <ActivateOptionForm
                    requestId={request.id}
                    locale={locale}
                    labels={{
                      amount: t("activate.amount"),
                      amountHint: t("activate.amountHint"),
                      currency: t("activate.currency"),
                      date: t("activate.date"),
                      chooseDate: t("chooseDate"),
                      method: t("activate.method"),
                      methodHint: t("activate.methodHint"),
                      invoiceNumber: t("activate.invoiceNumber"),
                      invoiceNumberHint: t("activate.invoiceNumberHint"),
                      invoiceFile: t("activate.invoiceFile"),
                      invoiceFileHint: t("activate.invoiceFileHint"),
                      submit: t("activate.submit"),
                      sending: t("activate.sending"),
                      done: t("activate.done"),
                    }}
                  />
                </MediaMessagesProvider>
              </section>
            ) : null}
            {choices.length > 0 ? (
              <section className="flex flex-col gap-2">
                <h2 className="text-body font-bold">{t("decision")}</h2>
                {actions.includes("deactivate") ? (
                  <p className="flex items-start gap-2 rounded-md bg-brand-sky px-3 py-2.5 text-sm font-medium">
                    <InfoIcon aria-hidden className="mt-0.5 size-4.5 shrink-0" />
                    {request.option === "qr_scan" ? t("effectQr") : t("effectCard")}
                  </p>
                ) : null}
                <AdminOptionDecisionForm
                  requestId={request.id}
                  choices={choices}
                  labels={{
                    reason: t("reason"),
                    reasonPlaceholder: t("reasonPlaceholder"),
                    pending: t("pending"),
                    done: t("done"),
                  }}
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
              {format.dateTime(event.startsAt, "eventCardDate")} ·{" "}
              {t("registered", { count: event.registeredCount })}
              {event.capacity !== null ? ` / ${t("capacity", { capacity: event.capacity })}` : null}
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
