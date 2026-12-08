import {
  ArrowLeftIcon,
  CheckIcon,
  FileTextIcon,
  MinusIcon,
  PaletteIcon,
  QrCodeIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Timeline } from "@/components/admin/timeline";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { AGENCY_NAME, type Locale } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { hasOption } from "../lib/has-option";
import { isQuoteValid } from "../lib/quote";
import { availableActions, isOpenStatus, type PaidOption } from "../lib/status";
import type { EventOptions, OptionRequestView } from "../queries";
import { OptionDecisionButtons } from "./option-decision-buttons";
import { getOptionLabels, OPTION_BADGE, type OptionLabels } from "./option-labels";
import { RequestOptionForm } from "./request-option-form";

const PLAN_ROWS = [
  "publish",
  "registrants",
  "standardCard",
  "manual",
  "qr",
  "custom",
  "report",
] as const;

/**
 * The organizer's plan and options for one event: Free versus paid in plain words, then
 * each paid option with its state and the next thing to do. No price is listed: every
 * option is quoted by the agency, and payment happens outside the platform.
 */
export async function OptionsView({ view, locale }: { view: EventOptions; locale: Locale }) {
  const t = await getTranslations("options");
  const scan = await getTranslations("scanner");
  const labels = await getOptionLabels(locale);
  const { event } = view;
  const active = view.options.filter(({ option }) => hasOption(event, option));
  const yes = (
    <>
      <CheckIcon aria-hidden className="size-4 shrink-0" />
      {t("plan.yes")}
    </>
  );
  const no = (
    <>
      <MinusIcon aria-hidden className="size-4 shrink-0" />
      {t("plan.no")}
    </>
  );
  const cell = (value: "yes" | "no" | string) =>
    value === "yes" ? yes : value === "no" ? no : <span>{value}</span>;
  const plan: Record<(typeof PLAN_ROWS)[number], { label: string; free: string; paid: string }> = {
    publish: { label: t("plan.rows.publish"), free: "yes", paid: "yes" },
    registrants: { label: t("plan.rows.registrants"), free: "yes", paid: "yes" },
    standardCard: { label: t("plan.rows.standardCard"), free: "yes", paid: t("plan.replaced") },
    manual: { label: t("plan.rows.manual"), free: "yes", paid: "yes" },
    qr: { label: t("plan.rows.qr"), free: "no", paid: "yes" },
    custom: { label: t("plan.rows.custom"), free: "no", paid: "yes" },
    report: {
      label: t("plan.rows.report"),
      free: t("plan.reportFree"),
      paid: t("plan.reportPaid"),
    },
  };

  return (
    <div className="flex flex-col gap-4 lg:gap-3.5">
      <Link
        href={{ pathname: "/organizer/events/[id]/overview", params: { id: event.id } }}
        className={cn(buttonVariants({ variant: "icon" }), "bg-card lg:hidden")}
        aria-label={t("back")}
      >
        <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
      </Link>
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="font-display text-h1">{t("title")}</h1>
        <p className="text-small text-muted-foreground lg:text-sm lg:font-medium">
          <bdi>{event.title}</bdi>
        </p>
      </div>

      {/* The offline flow, before anything is requested: nothing is paid online. */}
      <section aria-labelledby="how-it-works" className="flex flex-col gap-2.5">
        <h2 id="how-it-works" className="font-display text-h3">
          {t("steps.title")}
        </h2>
        <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { title: t("steps.request"), hint: t("steps.requestHint") },
            { title: t("steps.quote"), hint: t("steps.quoteHint") },
            { title: t("steps.pay"), hint: t("steps.payHint") },
            { title: t("steps.active"), hint: t("steps.activeHint") },
          ].map((step, index) => (
            <li key={step.title} className="flex items-start gap-3 rounded-lg bg-card p-3.5">
              <span
                aria-hidden
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-lime text-small font-extrabold"
              >
                {index + 1}
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-small font-bold">{step.title}</span>
                <span className="text-xs text-muted-foreground">{step.hint}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {/* Desktop (mockup): the plan tile, the two option tiles, then the comparison. */}
      <section aria-labelledby="plan" className="flex flex-col gap-2.5 lg:contents">
        <div className="flex flex-col gap-0.5 lg:sr-only">
          <h2 id="plan" className="font-display text-h2">
            {t("plan.title")}
          </h2>
          <p className="text-small text-muted-foreground">{t("plan.intro")}</p>
        </div>
        <Card
          className="gap-1 bg-brand-lime px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4 lg:bg-card lg:px-5 lg:py-4"
          data-testid="current-plan"
        >
          <div className="flex flex-col gap-1 lg:gap-0.5">
            <p className="text-xs font-semibold lg:text-muted-foreground">{t("plan.current")}</p>
            <p className="font-display text-h3 font-extrabold lg:text-h2">
              {active.length === 0
                ? t("plan.free")
                : active.map(({ option }) => labels.names[option]).join(" + ")}
            </p>
            <p className="text-small">
              {hasOption(event, "custom_card")
                ? t("plan.customCardLine")
                : t("plan.standardCardLine")}
            </p>
          </div>
          <p className="hidden text-small font-medium text-muted-foreground lg:block">
            {t("plan.freeNote")}
          </p>
        </Card>
        <div className="overflow-hidden rounded-lg bg-card lg:order-last">
          <table className="w-full text-start text-small">
            <caption className="sr-only">{t("plan.caption")}</caption>
            <thead>
              <tr className="border-b border-border text-xs">
                <th scope="col" className="p-3 text-start font-semibold">
                  {t("plan.capability")}
                </th>
                <th scope="col" className="p-3 text-start font-semibold">
                  {t("plan.freeColumn")}
                </th>
                <th scope="col" className="p-3 text-start font-semibold">
                  {t("plan.paidColumn")}
                </th>
              </tr>
            </thead>
            <tbody>
              {PLAN_ROWS.map((key) => (
                <tr key={key} className="border-b border-border last:border-0">
                  <th scope="row" className="p-3 text-start font-medium">
                    {plan[key].label}
                  </th>
                  <td className="p-3">
                    <span className="inline-flex items-center gap-1">{cell(plan[key].free)}</span>
                  </td>
                  <td className="p-3">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      {cell(plan[key].paid)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {hasOption(event, "qr_scan") && (
        <Link
          href={{ pathname: "/organizer/events/[id]/scan-agents", params: { id: event.id } }}
          className={cn(buttonVariants({ variant: "secondary" }), "lg:hidden")}
        >
          {scan("agents")}
        </Link>
      )}

      <section aria-labelledby="paid-options" className="flex flex-col gap-2.5">
        <h2 id="paid-options" className="font-display text-h2 lg:sr-only">
          {t("paidTitle")}
        </h2>
        <FormMessagesProvider>
          <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-2 lg:gap-4">
            {view.options.map((entry) => (
              <li key={entry.option}>
                <OptionCard
                  eventId={event.id}
                  eventOpen={event.status !== "cancelled" && event.status !== "archived"}
                  option={entry.option}
                  request={entry.request}
                  history={labels.timeline(entry.history, "organizer")}
                  labels={labels}
                  now={view.now}
                />
              </li>
            ))}
          </ul>
        </FormMessagesProvider>
      </section>
    </div>
  );
}

async function OptionCard({
  eventId,
  eventOpen,
  option,
  request,
  history,
  labels,
  now,
}: {
  eventId: string;
  eventOpen: boolean;
  option: PaidOption;
  request: OptionRequestView | null;
  history: ReturnType<OptionLabels["timeline"]>;
  labels: OptionLabels;
  now: Date;
}) {
  const t = await getTranslations("options");
  const open = request !== null && isOpenStatus(request.status);
  const copy =
    option === "qr_scan"
      ? {
          description: t("qr.description"),
          features: [t("qr.offline"), t("qr.agents"), t("qr.report")],
        }
      : {
          description: t("custom.description"),
          features: [t("custom.colours"), t("custom.preview")],
        };
  const actions = request ? availableActions(request.status, "organizer") : [];
  const decisionLabels = {
    accept: t("actions.accept"),
    decline: t("actions.decline"),
    cancel: t("actions.cancel"),
  };
  const buttons = (choices: readonly ("accept" | "decline" | "cancel")[]) =>
    request ? (
      <OptionDecisionButtons
        eventId={eventId}
        requestId={request.id}
        choices={choices
          .filter((decision) => actions.includes(decision))
          .map((decision) => ({ decision, label: decisionLabels[decision] }))}
        pending={t("actions.pending")}
      />
    ) : null;
  const howToPay = <p className="text-small">{t("howToPay", { agency: AGENCY_NAME })}</p>;
  const invoice = request?.invoiceNumber ? (
    <p className="flex flex-wrap items-center gap-2 text-small">
      <FileTextIcon aria-hidden className="size-4 shrink-0" />
      <span>{t("invoice", { number: request.invoiceNumber })}</span>
      {request.hasInvoiceFile ? (
        <a
          href={`/api/option-invoices/${request.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
        >
          {t("openInvoice")}
          <span className="sr-only">{t("newTab")}</span>
        </a>
      ) : null}
    </p>
  ) : null;

  let state: React.ReactNode;
  if (!open) {
    state = (
      <div className="flex flex-col gap-3">
        {request ? (
          <p className="rounded-md bg-muted px-3 py-2.5 text-small">
            {t("previous", { status: labels.statuses[request.status] })}
            {request.closingReason ? (
              <span className="mt-1 block font-semibold whitespace-pre-line" dir="auto">
                {request.closingReason}
              </span>
            ) : null}
          </p>
        ) : null}
        {eventOpen ? (
          <RequestOptionForm
            eventId={eventId}
            option={option}
            labels={{
              note: t("request.note"),
              noteHint: t("request.noteHint"),
              submit: t("request.submit"),
              sending: t("request.sending"),
            }}
          />
        ) : (
          <p className="text-small text-muted-foreground">{t("unavailable")}</p>
        )}
      </div>
    );
  } else {
    switch (request.status) {
      case "requested":
        state = (
          <div className="flex flex-col gap-3">
            <p className="text-small">{t("state.requested")}</p>
            {buttons(["cancel"])}
          </div>
        );
        break;
      case "quoted": {
        const valid = isQuoteValid(request.quoteValidUntil, now);
        state = (
          <div className="flex flex-col gap-3">
            <div
              className="flex flex-col gap-1 rounded-md bg-brand-sky px-3 py-3"
              data-testid="quote"
            >
              <p className="text-xs font-semibold">{t("quote.title")}</p>
              {request.quoteAmount !== null && request.quoteCurrency ? (
                <p className="font-display text-stat tabular-nums">
                  <bdi>{labels.amount(request.quoteAmount, request.quoteCurrency)}</bdi>
                </p>
              ) : null}
              {request.quoteValidUntil ? (
                <p className="text-small font-semibold">
                  {valid
                    ? t("quote.validUntil", { date: labels.day(request.quoteValidUntil) })
                    : t("quote.expired", { date: labels.day(request.quoteValidUntil) })}
                </p>
              ) : null}
              {request.quoteNote ? (
                <p className="text-small whitespace-pre-line" dir="auto">
                  {request.quoteNote}
                </p>
              ) : null}
            </div>
            {howToPay}
            {valid ? buttons(["accept", "decline"]) : buttons(["decline"])}
          </div>
        );
        break;
      }
      case "accepted":
        state = (
          <div className="flex flex-col gap-3">
            <p className="text-small font-semibold">{t("state.accepted")}</p>
            {howToPay}
            {buttons(["cancel"])}
          </div>
        );
        break;
      case "paid":
        state = (
          <div className="flex flex-col gap-2">
            <p className="text-small">{t("state.paid")}</p>
            {invoice}
          </div>
        );
        break;
      case "active":
        state = (
          <div className="flex flex-col gap-2">
            <p className="text-small font-semibold">
              {option === "qr_scan" ? t("state.activeQr") : t("state.activeCard")}
            </p>
            {invoice}
          </div>
        );
        break;
      default:
        state = null;
    }
  }

  return (
    <Card
      className={cn(
        "h-full gap-3 p-4 lg:p-5.5 lg:[&_[data-testid=quote]]:bg-card",
        option === "qr_scan" ? "lg:bg-brand-sky" : "lg:bg-brand-peach",
      )}
      data-testid={`option-${option}`}
    >
      <header className="flex flex-col gap-1.5 lg:grid lg:grid-cols-[1fr_auto] lg:items-center lg:gap-x-3 lg:gap-y-3">
        <span
          aria-hidden
          className="hidden size-12 items-center justify-center rounded-md bg-card lg:order-1 lg:flex"
        >
          {option === "qr_scan" ? (
            <QrCodeIcon className="size-6" />
          ) : (
            <PaletteIcon className="size-6" />
          )}
        </span>
        <StatusBadge
          className="lg:order-2 lg:justify-self-end"
          status={request && open ? OPTION_BADGE[request.status] : "draft"}
          label={request && open ? labels.statuses[request.status] : t("notRequested")}
        />
        <h3 className="font-display text-h3 font-extrabold lg:order-3 lg:col-span-2 lg:text-tile">
          {labels.names[option]}
        </h3>
        <p className="text-small lg:order-4 lg:col-span-2 lg:text-sm lg:font-medium">
          {copy.description}
        </p>
        <ul className="flex flex-col gap-1 text-small lg:order-5 lg:col-span-2 lg:gap-2 lg:text-sm">
          {copy.features.map((feature) => (
            <li key={feature} className="flex items-start gap-2">
              <CheckIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
              {feature}
            </li>
          ))}
        </ul>
      </header>
      {state}
      {history.length > 0 ? (
        <details className="rounded-md bg-muted px-3 py-2">
          <summary className="flex min-h-11 cursor-pointer items-center text-small font-semibold">
            {t("history.title")}
          </summary>
          <div className="pt-2 pb-1">
            <Timeline label={t("history.title")} empty="" entries={history} />
          </div>
        </details>
      ) : null}
    </Card>
  );
}
