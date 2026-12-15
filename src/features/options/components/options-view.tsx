import { ArrowLeftIcon, CheckIcon, FileTextIcon, LifeBuoyIcon, MinusIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Timeline } from "@/components/admin/timeline";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { buttonVariants } from "@/components/ui/button-variants";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import type { OptionStage, PaidOption } from "../lib/status";
import type { EventOptions } from "../queries";
import { OptionArt } from "./option-art";
import { OptionCancelButton } from "./option-cancel-button";
import { getOptionLabels, type OptionLabels } from "./option-labels";
import { OptionRequestButton, type OptionRequestLabels } from "./option-request-button";
import { OptionStagePill } from "./option-stage-pill";

const PANEL_TONE: Record<PaidOption, string> = {
  qr_scan: "bg-brand-sky",
  custom_card: "bg-brand-peach",
};

/** The label of each stage, shared by the pills of every organizer screen. */
export async function getStageLabels(): Promise<Record<OptionStage, string>> {
  const t = await getTranslations("options.stages");
  return { available: t("available"), pending: t("pending"), active: t("active") };
}

/** The one-tap request's labels, for every screen that offers an option. */
export async function getRequestLabels(both = false): Promise<OptionRequestLabels> {
  const t = await getTranslations("options.request");
  return {
    cta: both ? t("both") : t("cta"),
    sending: t("sending"),
    phone: t("phone"),
    phoneHint: t("phoneHint"),
    send: t("send"),
    done: t("done"),
  };
}

/** Why the organizer landed here, when it was not by choice: a page of an option, or a reminder. */
export const OPTIONS_ARRIVALS = ["scan-agents", "card-template", "reminder"] as const;
export type OptionsArrival = (typeof OPTIONS_ARRIVALS)[number];

/** The option each arrival is about. */
const ARRIVAL_OPTION = {
  "scan-agents": "qr_scan",
  "card-template": "custom_card",
  reminder: "qr_scan",
} as const;

/**
 * The event's paid options, sold rather than described: each option shows what it does
 * for the organizer, its participants and sponsors, with a picture of the card, then one
 * tap ("I'm interested") and the agency calls back. While the agency is on it, the
 * card shows where the request stands; once active, the next thing to do. How it works
 * and the free plan come after, the comparison folded away.
 */
export async function OptionsView({
  view,
  locale,
  from,
}: {
  view: EventOptions;
  locale: Locale;
  from?: OptionsArrival | null;
}) {
  const t = await getTranslations("options");
  const tn = await getTranslations("optionOffer.redirect");
  const arrivals: Record<OptionsArrival, string> = {
    "scan-agents": tn("scanAgents"),
    "card-template": tn("cardTemplate"),
    reminder: tn("reminder"),
  };
  const labels = await getOptionLabels(locale);
  const stages = await getStageLabels();
  const { event } = view;
  const format = getAppFormatter({ locale, timeZone: event.timezone });
  const open = event.status !== "cancelled" && event.status !== "archived";
  const available = view.options.filter((entry) => entry.stage === "available");

  return (
    <div className="flex flex-col gap-5 lg:gap-6">
      <Link
        href={{ pathname: "/organizer/events/[id]/overview", params: { id: event.id } }}
        className={cn(buttonVariants({ variant: "icon" }), "bg-card lg:hidden")}
        aria-label={t("back")}
      >
        <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
      </Link>
      <header className="flex max-w-3xl flex-col gap-2">
        <h1 className="font-display text-h1 text-balance">{t("title")}</h1>
        <p className="font-display text-h3 font-extrabold">
          <bdi>{event.title}</bdi>
          <span className="font-sans text-small font-semibold text-muted-foreground">
            {" · "}
            {format.dateTime(event.startsAt, "eventCardDate")}
          </span>
        </p>
        <p className="text-sm text-pretty text-muted-foreground lg:text-body">{t("lead")}</p>
      </header>

      {open ? null : (
        <p className="rounded-md bg-muted px-4 py-3 text-small font-semibold">{t("unavailable")}</p>
      )}
      {/* Sent here by a page of an option, or a reminder: say why, while it can be asked. */}
      {open &&
      from &&
      view.options.some(
        (entry) => entry.option === ARRIVAL_OPTION[from] && entry.stage === "available",
      ) ? (
        <p
          role="status"
          data-testid="arrival-notice"
          className="max-w-3xl rounded-md bg-brand-lime px-4 py-3 text-small font-semibold"
        >
          {arrivals[from]}
        </p>
      ) : null}

      <FormMessagesProvider>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
          {view.options.map((entry) => (
            <OptionPanel
              key={entry.option}
              entry={entry}
              eventId={event.id}
              open={open}
              phone={view.phone}
              stageLabel={stages[entry.stage]}
              labels={labels}
            />
          ))}
        </div>
        {open && available.length === 2 ? (
          <section
            aria-label={t("request.bothLead")}
            className="flex flex-col gap-3 rounded-lg bg-brand-green p-4 text-white sm:flex-row sm:items-center sm:justify-between lg:px-6"
          >
            <p className="font-display text-h3 font-extrabold">{t("request.bothLead")}</p>
            <OptionRequestButton
              eventId={event.id}
              options={["qr_scan", "custom_card"]}
              phoneKnown={view.phone !== null}
              labels={await getRequestLabels(true)}
              tone="lime"
              className="[&_label]:text-white [&_p]:text-white"
              testId="request-both"
            />
          </section>
        ) : null}
      </FormMessagesProvider>

      <section aria-labelledby="how-it-works" className="flex flex-col gap-3">
        <h2 id="how-it-works" className="font-display text-h2">
          {t("how.title")}
        </h2>
        <ol className="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-3">
          {[
            { title: t("how.click"), hint: t("how.clickHint") },
            { title: t("how.call"), hint: t("how.callHint") },
            { title: t("how.active"), hint: t("how.activeHint") },
          ].map((step, index) => (
            <li key={step.title} className="flex items-start gap-3">
              <span
                aria-hidden
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-lime font-display text-small font-extrabold"
              >
                {index + 1}
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-bold">{step.title}</span>
                <span className="text-small text-pretty text-muted-foreground">{step.hint}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="free-plan" className="flex flex-col gap-2">
        <p id="free-plan" className="text-sm font-semibold text-pretty">
          {t("free.line")}
        </p>
        <details className="group rounded-lg bg-card">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 text-sm font-bold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            {t("free.compare")}
          </summary>
          <ComparisonTable />
        </details>
      </section>

      <Link
        href={{ pathname: "/organizer/support/new", query: { event: event.id } }}
        className="inline-flex min-h-11 w-fit items-center gap-2 rounded-sm text-sm font-semibold underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <LifeBuoyIcon aria-hidden className="size-4.5" />
        {t("question")}
      </Link>
    </div>
  );
}

async function OptionPanel({
  entry,
  eventId,
  open,
  phone,
  stageLabel,
  labels,
}: {
  entry: EventOptions["options"][number];
  eventId: string;
  open: boolean;
  phone: string | null;
  stageLabel: string;
  labels: OptionLabels;
}) {
  const t = await getTranslations("options");
  const { option, stage, request } = entry;
  const qr = option === "qr_scan";
  const points = qr
    ? [t("qr.card"), t("qr.scan"), t("qr.report")]
    : [t("custom.colours"), t("custom.design"), t("custom.preview")];
  const history = labels.timeline(entry.history, "organizer");
  const params = { id: eventId };
  const callbackPhone = request?.callbackPhone ?? phone;

  return (
    <article
      data-testid={`option-${option}`}
      data-stage={stage}
      aria-labelledby={`option-${option}-name`}
      className={cn("flex flex-col gap-4 rounded-lg p-4 sm:p-5 lg:p-6", PANEL_TONE[option])}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <OptionStagePill stage={stage} label={stageLabel} className="w-fit" />
          <h2 id={`option-${option}-name`} className="font-display text-h2">
            {labels.names[option]}
          </h2>
          <p className="text-body font-bold text-balance">
            {qr ? t("qr.headline") : t("custom.headline")}
          </p>
        </div>
        <OptionArt option={option} className="hidden sm:block" />
      </div>
      <ul className="flex flex-col gap-2 text-sm">
        {points.map((point) => (
          <li key={point} className="flex items-start gap-2">
            <CheckIcon aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={2.6} />
            <span className="text-pretty">{point}</span>
          </li>
        ))}
      </ul>

      <div className="mt-auto flex flex-col gap-3">
        {stage === "available" && open ? (
          <>
            <OptionRequestButton
              eventId={eventId}
              options={[option]}
              phoneKnown={phone !== null}
              labels={await getRequestLabels()}
              testId={`request-${option}`}
            />
            <p className="text-small font-medium">{t("request.reassurance")}</p>
          </>
        ) : null}

        {stage === "pending" ? (
          <div className="flex flex-col gap-3 rounded-md bg-card p-3.5" data-testid="pending">
            <ol className="flex flex-col gap-2 text-small sm:flex-row sm:gap-4">
              {[
                { label: t("pending.received"), state: "done" },
                { label: t("pending.call"), state: "current" },
                { label: t("pending.active"), state: "next" },
              ].map((step) => (
                <li
                  key={step.label}
                  aria-current={step.state === "current" ? "step" : undefined}
                  className={cn(
                    "flex items-center gap-1.5",
                    step.state === "next" ? "text-muted-foreground" : "font-bold",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-full",
                      step.state === "done" && "bg-brand-green text-white",
                      step.state === "current" && "bg-warning ring-2 ring-warning/40",
                      step.state === "next" && "border-2 border-border",
                    )}
                  >
                    {step.state === "done" ? (
                      <CheckIcon className="size-3.5" strokeWidth={3} />
                    ) : null}
                  </span>
                  {step.label}
                </li>
              ))}
            </ol>
            <p className="text-sm text-pretty">
              {callbackPhone
                ? // Isolated: the number stays left to right inside Arabic text.
                  t("pending.callOn", { phone: `\u2066${callbackPhone}\u2069` })
                : t("pending.callByEmail")}
            </p>
            {request ? (
              <OptionCancelButton
                eventId={eventId}
                requestId={request.id}
                labels={{ cancel: t("pending.cancel"), cancelling: t("pending.cancelling") }}
              />
            ) : null}
          </div>
        ) : null}

        {stage === "active" ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm font-semibold text-pretty">
              {qr ? t("active.qr") : t("active.card")}
            </p>
            {open ? (
              <div className="flex flex-wrap gap-2">
                <Link
                  href={
                    qr
                      ? { pathname: "/organizer/events/[id]/scan-agents", params }
                      : { pathname: "/organizer/events/[id]/card", params }
                  }
                  className={buttonVariants({ size: "md" })}
                >
                  {qr ? t("active.agents") : t("active.design")}
                </Link>
                <Link
                  href={
                    qr
                      ? { pathname: "/scan/[eventId]", params: { eventId } }
                      : { pathname: "/organizer/events/[id]/card-template", params }
                  }
                  className={cn(buttonVariants({ variant: "ghost" }), "bg-card")}
                >
                  {qr ? t("active.scanner") : t("active.template")}
                </Link>
              </div>
            ) : null}
            {request?.invoiceNumber ? (
              <p className="flex flex-wrap items-center gap-x-2 text-small">
                <FileTextIcon aria-hidden className="size-4 shrink-0" />
                <span dir="ltr">{t("invoice", { number: request.invoiceNumber })}</span>
                {request.hasInvoiceFile ? (
                  <a
                    href={`/api/option-invoices/${request.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center font-bold underline underline-offset-4"
                  >
                    {t("openInvoice")}
                    <span className="sr-only">{t("newTab")}</span>
                  </a>
                ) : null}
              </p>
            ) : null}
          </div>
        ) : null}

        {history.length > 0 ? (
          <details className="rounded-md bg-card/60 px-3">
            <summary className="flex min-h-11 cursor-pointer items-center text-small font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
              {t("history.title")}
            </summary>
            <div className="pt-1 pb-3">
              <Timeline label={t("history.title")} empty="" entries={history} />
            </div>
          </details>
        ) : null}
      </div>
    </article>
  );
}

/** Free versus each option, only the lines that differ (the rest is "always free"). */
async function ComparisonTable() {
  const t = await getTranslations("options");
  const yes = (
    <span className="inline-flex items-center gap-1 font-bold">
      <CheckIcon aria-hidden className="size-4 shrink-0" />
      {t("free.yes")}
    </span>
  );
  const no = (
    <span className="inline-flex items-center gap-1 text-muted-foreground">
      <MinusIcon aria-hidden className="size-4 shrink-0" />
      {t("free.no")}
    </span>
  );
  const rows = [
    { label: t("free.rows.qr"), free: no, qr: yes, custom: no },
    { label: t("free.rows.custom"), free: no, qr: no, custom: yes },
    {
      label: t("free.rows.standardCard"),
      free: yes,
      qr: yes,
      custom: <span>{t("free.replaced")}</span>,
    },
    {
      label: t("free.rows.report"),
      free: <span>{t("free.reportFree")}</span>,
      qr: <span className="font-bold">{t("free.reportPaid")}</span>,
      custom: <span>{t("free.reportFree")}</span>,
    },
  ];
  return (
    <div className="overflow-x-auto px-1 pb-2">
      <table className="w-full min-w-[34rem] border-collapse text-small">
        <caption className="sr-only">{t("free.caption")}</caption>
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th scope="col" className="px-3 py-2.5 text-start font-bold">
              {t("free.capability")}
            </th>
            <th scope="col" className="px-3 py-2.5 text-start font-bold">
              {t("free.freeColumn")}
            </th>
            <th scope="col" className="px-3 py-2.5 text-start font-bold">
              {t("names.qrScan")}
            </th>
            <th scope="col" className="px-3 py-2.5 text-start font-bold">
              {t("names.customCard")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-b border-muted last:border-0">
              <th scope="row" className="px-3 py-2.5 text-start font-semibold">
                {row.label}
              </th>
              <td className="px-3 py-2.5">{row.free}</td>
              <td className="px-3 py-2.5">{row.qr}</td>
              <td className="px-3 py-2.5">{row.custom}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
