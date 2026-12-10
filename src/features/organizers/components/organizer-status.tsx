import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleDashedIcon,
  ClockIcon,
  HourglassIcon,
  MailIcon,
  PencilIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { Logo } from "@/components/logo";
import { buttonVariants } from "@/components/ui/button-variants";
import { ORGANIZER } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { pendingHeadline } from "../lib/request-stage";
import type { OrganizerStatus } from "../lib/status";
import type { ProfileFieldLabels } from "./profile-fields";

/** An application that is not (or no longer) approved: what its page shows. */
export type OrganizerRequestView = {
  name: string;
  status: Exclude<OrganizerStatus, "approved">;
  decisionReason: string | null;
  /** The latest submission (a resubmission updates it). */
  updatedAt: Date;
};

/** What the person sent, shown read-only while the team reviews it. */
export type OrganizerRequestSummary = {
  labels: ProfileFieldLabels;
  typeLabel: string | null;
  cityLabel: string | null;
  description: string | null;
  websiteUrl: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  documentCount: number;
};

const ACTION = cn(buttonVariants(), "w-full sm:w-auto sm:self-start");

/**
 * "Ma demande organisateur": the page of one organizer application, on its own (not a
 * settings tab). The state is the page title: sent or under review (the three steps,
 * the usual answer time, what was sent), to correct (the reason, answers kept) or
 * suspended (the reason, check-in on event days). `contactEmail` is the team's address
 * when one is configured; `checkIn` lists a suspended organizer's event-day pages.
 */
export async function OrganizerRequestPanel({
  organizer,
  now,
  contactEmail,
  summary,
  checkIn,
}: {
  organizer: OrganizerRequestView;
  now: Date;
  contactEmail: string | null;
  summary: OrganizerRequestSummary | null;
  checkIn: ReactNode;
}) {
  const t = await getTranslations("organizerStatus");
  const help = contactEmail
    ? t.rich("help", {
        email: contactEmail,
        link: (chunks) => (
          <a href={`mailto:${contactEmail}`} className="font-semibold underline" dir="ltr">
            {chunks}
          </a>
        ),
      })
    : null;

  switch (organizer.status) {
    case "pending": {
      const headline = pendingHeadline(organizer.updatedAt, now, ORGANIZER.sentHeadlineMinutes);
      return (
        <RequestFrame
          eyebrow={t("pageTitle")}
          back={t("back")}
          title={headline === "sent" ? t("pending.title") : t("pending.titleReviewing")}
          body={t("pending.body", { name: "{name}" })}
          name={organizer.name}
          mascot="celebrate"
        >
          <PendingSteps submittedAt={organizer.updatedAt} />
          <section className="flex items-start gap-3 rounded-xl bg-brand-sky p-5 lg:p-6">
            <HourglassIcon aria-hidden className="mt-0.5 size-5 shrink-0" />
            <div className="flex flex-col gap-1">
              <h2 className="font-display text-base font-extrabold">
                {t("wait", { hours: ORGANIZER.reviewHours })}
              </h2>
              <p className="text-small">{t("waitBody")}</p>
              {help ? <p className="text-small">{help}</p> : null}
            </div>
          </section>
          {summary ? <SentSummary summary={summary} name={organizer.name} /> : null}
        </RequestFrame>
      );
    }
    case "rejected":
      return (
        <RequestFrame
          eyebrow={t("pageTitle")}
          back={t("back")}
          title={t("rejected.title")}
          body={t("rejected.body", { name: "{name}" })}
          name={organizer.name}
          mascot="default"
        >
          <section className="flex flex-col gap-4 rounded-xl bg-card p-5 lg:p-6">
            {organizer.decisionReason ? (
              <div className="rounded-lg bg-brand-peach p-4">
                <h2 className="text-small font-bold">{t("reason")}</h2>
                <p className="mt-1 text-small whitespace-pre-line" dir="auto">
                  {organizer.decisionReason}
                </p>
              </div>
            ) : null}
            <p className="flex items-start gap-2.5 text-small">
              <ShieldCheckIcon aria-hidden className="mt-0.5 size-4.5 shrink-0 text-success" />
              {t("rejected.kept")}
            </p>
            <Link href="/become-organizer" className={ACTION}>
              <PencilIcon aria-hidden />
              {t("rejected.action")}
            </Link>
            {help ? <p className="text-small text-muted-foreground">{help}</p> : null}
          </section>
        </RequestFrame>
      );
    case "suspended":
      return (
        <RequestFrame
          eyebrow={t("pageTitle")}
          back={t("back")}
          title={t("suspended.title")}
          body={t("suspended.body")}
          name={organizer.name}
          mascot="default"
        >
          <section className="flex flex-col gap-4 rounded-xl bg-card p-5 lg:p-6">
            {organizer.decisionReason ? (
              <div className="rounded-lg bg-muted p-4">
                <h2 className="text-small font-bold">{t("reason")}</h2>
                <p className="mt-1 text-small whitespace-pre-line" dir="auto">
                  {organizer.decisionReason}
                </p>
              </div>
            ) : null}
            {checkIn}
            {contactEmail ? (
              <a
                href={`mailto:${contactEmail}`}
                className={cn(buttonVariants({ variant: "secondary" }), "self-start")}
              >
                <MailIcon aria-hidden />
                {t("suspended.action")}
              </a>
            ) : null}
          </section>
        </RequestFrame>
      );
    default: {
      const unreachable: never = organizer.status;
      throw new Error(`Unknown organizer status ${String(unreachable)}`);
    }
  }
}

/** The page frame: back to the account (phones), then the mascot, the state and its text. */
function RequestFrame({
  eyebrow,
  back,
  title,
  body,
  name,
  mascot,
  children,
}: {
  eyebrow: string;
  back: string;
  title: string;
  /** The body text, with `{name}` where the organization's name goes. */
  body: string;
  name: string;
  mascot: "default" | "celebrate";
  children: ReactNode;
}) {
  const [before, after] = body.split("{name}");
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 lg:gap-4">
      <Link
        href="/profile"
        className={cn(buttonVariants({ variant: "icon" }), "lg:hidden")}
        aria-label={back}
      >
        <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
      </Link>
      <header className="flex flex-col items-center gap-3 rounded-xl bg-card px-5 py-6 text-center sm:flex-row sm:gap-6 sm:text-start lg:gap-8 lg:p-8">
        <Logo size={72} variant={mascot} />
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="text-caption font-bold tracking-wide text-muted-foreground uppercase">
            {eyebrow}
          </p>
          <h1 className="font-display text-h1">{title}</h1>
          <p className="text-small text-muted-foreground lg:text-base lg:font-medium">
            {before}
            {after === undefined ? null : (
              <>
                <bdi className="font-semibold text-foreground">{name}</bdi>
                {after}
              </>
            )}
          </p>
        </div>
      </header>
      {children}
    </div>
  );
}

/** Received (done), under review (current), account active (to come), with spoken states. */
async function PendingSteps({ submittedAt }: { submittedAt: Date }) {
  const t = await getTranslations("organizerStatus");
  const format = await getFormatter();
  const steps = [
    {
      state: "done",
      spoken: t("stepState.done"),
      title: t("pending.received"),
      detail: format.dateTime(submittedAt, "eventDateTime"),
      icon: <CheckIcon aria-hidden className="size-4" />,
      tile: "lg:bg-success lg:text-success-foreground",
      dot: "bg-success text-success-foreground lg:bg-success-foreground lg:text-success",
    },
    {
      state: "current",
      spoken: t("stepState.current"),
      title: t("pending.review"),
      detail: t("pending.reviewBody"),
      icon: <ClockIcon aria-hidden className="size-4" />,
      tile: "lg:bg-brand-peach",
      dot: "bg-warning text-warning-foreground",
    },
    {
      state: "upcoming",
      spoken: t("stepState.upcoming"),
      title: t("pending.active"),
      detail: t("pending.activeBody"),
      icon: <CircleDashedIcon aria-hidden className="size-4" />,
      tile: "lg:bg-muted",
      dot: "bg-muted text-muted-foreground ring-1 ring-border ring-inset lg:bg-card",
    },
  ] as const;
  return (
    <ol
      aria-label={t("stepsLabel")}
      className="flex flex-col gap-4 rounded-xl bg-card p-5 lg:grid lg:grid-cols-3 lg:gap-3 lg:p-4"
    >
      {steps.map((step) => (
        <li
          key={step.state}
          aria-current={step.state === "current" ? "step" : undefined}
          className={cn("flex items-start gap-3 lg:flex-col lg:rounded-lg lg:p-4", step.tile)}
        >
          <span
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-full",
              step.dot,
            )}
          >
            {step.icon}
          </span>
          <span className="flex flex-col">
            <span className="text-small font-bold">{step.title}</span>
            <span className="sr-only">{step.spoken}</span>
            <span
              className={cn(
                "text-caption",
                step.state === "done" ? "text-muted-foreground lg:text-current" : "",
                step.state === "current" ? "text-muted-foreground lg:text-foreground" : "",
                step.state === "upcoming" ? "text-muted-foreground" : "",
              )}
            >
              {step.detail}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** "Voir ma demande": the answers as sent, folded by default. */
async function SentSummary({ summary, name }: { summary: OrganizerRequestSummary; name: string }) {
  const t = await getTranslations("organizerStatus");
  const { labels } = summary;
  const rows: [string, string | null, "auto" | "ltr"][] = [
    [labels.name, name, "auto"],
    [labels.organizationType, summary.typeLabel, "auto"],
    [labels.city, summary.cityLabel, "auto"],
    [labels.description, summary.description, "auto"],
    [labels.website, summary.websiteUrl, "ltr"],
    [labels.contactEmail, summary.contactEmail, "ltr"],
    [labels.contactPhone, summary.contactPhone, "ltr"],
    [t("summaryDocumentsLabel"), t("summaryDocuments", { count: summary.documentCount }), "auto"],
  ];
  return (
    <details className="group rounded-xl bg-card">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-5 font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:px-6 [&::-webkit-details-marker]:hidden">
        {t("summary")}
        <ChevronDownIcon
          aria-hidden
          className="size-5 shrink-0 transition-transform duration-180 group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className="flex flex-col gap-3 px-5 pb-5 lg:px-6 lg:pb-6">
        <dl className="grid gap-2 sm:grid-cols-2">
          {rows
            .filter(([, value]) => value)
            .map(([label, value, dir]) => (
              <div
                key={label}
                className={cn(
                  "flex min-w-0 flex-col gap-0.5 rounded-md bg-muted px-3 py-2.5",
                  label === labels.description && "sm:col-span-2",
                )}
              >
                <dt className="text-caption text-muted-foreground">{label}</dt>
                <dd className="text-small font-semibold break-words whitespace-pre-line" dir={dir}>
                  {value}
                </dd>
              </div>
            ))}
        </dl>
        <p className="text-caption text-muted-foreground">{t("summaryNote")}</p>
      </div>
    </details>
  );
}
