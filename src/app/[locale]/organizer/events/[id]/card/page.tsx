import { DownloadIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { z } from "zod";

import { MediaMessagesProvider } from "@/components/media/media-messages-provider";
import { PageHeader } from "@/components/page-header";
import { getOrganizerCardPage } from "@/features/cards/artwork-queries";
import { CardArtworkForm } from "@/features/cards/components/card-artwork-form";
import { WithdrawArtworkButton } from "@/features/cards/components/withdraw-artwork-button";
import { ARTWORK_STEPS } from "@/features/cards/lib/artwork-steps";
import { templateSample } from "@/features/cards/template-samples";
import type { Locale } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cardArtwork");
  return { title: t("title"), robots: { index: false } };
}

const TEMPLATES = [
  ["portrait", "png"],
  ["portrait", "svg"],
  ["landscape", "png"],
  ["landscape", "svg"],
] as const;

/** The organizer's own card design: template, upload, checks, then HEC and approval. */
export default async function OrganizerCardPage({
  params,
}: PageProps<"/[locale]/organizer/events/[id]/card">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const locale = (await getLocale()) as Locale;
  const view = await getOrganizerCardPage(id, locale);
  if (!view) notFound();
  const t = await getTranslations("cardArtwork");
  const { step, submission } = view;
  const current = ARTWORK_STEPS.indexOf(step);
  const canEdit = step === "design" || step === "check";
  const open = submission?.status === "submitted" || submission?.status === "in_progress";
  const sample = await templateSample(locale);
  const samples = [
    { ...sample, event: view.event, organizer: view.organizer },
    { ...sample, firstName: t("samples.arabicFirst"), lastName: t("samples.arabicLast") },
    { ...sample, firstName: t("samples.longFirst"), lastName: t("samples.longLast") },
  ].map((card) => ({ ...card, event: view.event, organizer: view.organizer }));
  const messages = await getMessages();
  const stepLabels = {
    design: t("steps.design"),
    check: t("steps.check"),
    hec: t("steps.hec"),
    approval: t("steps.approval"),
    live: t("steps.live"),
  };
  return (
    <>
      <Link
        href={{ pathname: "/organizer/events/[id]/options", params: { id } }}
        className="inline-flex min-h-11 items-center underline"
      >
        {t("back")}
      </Link>
      <PageHeader title={t("title")} />
      <p className="font-bold">{view.event.title}</p>
      <ol className="grid grid-cols-5 gap-2" aria-label={t("steps.label")} data-testid="card-steps">
        {ARTWORK_STEPS.map((key, index) => (
          <li
            key={key}
            aria-current={index === current ? "step" : undefined}
            className={cn(
              "flex min-w-0 flex-col gap-1 text-small",
              index === current ? "font-bold" : "text-muted-foreground",
            )}
          >
            <span
              aria-hidden
              className={cn("h-1.5 rounded-full", index <= current ? "bg-primary" : "bg-border")}
            />
            <span className="wrap-anywhere">
              {t("steps.item", { number: String(index + 1), label: stepLabels[key] })}
            </span>
          </li>
        ))}
      </ol>

      {step === "check" || step === "hec" ? (
        <section className="grid gap-2 rounded-lg bg-card p-tile" role="status">
          <p className="font-bold">
            {step === "check" ? t("status.submitted") : t("status.inProgress")}
          </p>
          {submission?.check?.warnings.includes("no_bleed") ? <p>{t("file.noBleed")}</p> : null}
        </section>
      ) : null}
      {step === "approval" || step === "live" ? (
        <section className="grid gap-2 rounded-lg bg-card p-tile">
          <p role="status">{step === "approval" ? t("status.approval") : t("status.live")}</p>
          <Link
            href={{ pathname: "/organizer/events/[id]/card-template", params: { id } }}
            className="inline-flex min-h-11 w-fit items-center font-bold underline"
          >
            {step === "approval" ? t("status.review") : t("status.seeLive")}
          </Link>
        </section>
      ) : null}

      <section className="grid gap-2 rounded-lg bg-card p-tile">
        <h2 className="font-display text-h3 font-extrabold">{t("template.title")}</h2>
        <p className="text-small text-muted-foreground">{t("template.hint")}</p>
        <ul className="flex flex-wrap gap-2">
          {TEMPLATES.map(([orientation, format]) => (
            <li key={`${orientation}-${format}`}>
              <a
                href={`/brand/card-template/gabarit-carte-${orientation === "portrait" ? "portrait" : "paysage"}.${format}`}
                download
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-muted px-4 font-bold"
              >
                <DownloadIcon aria-hidden className="size-4" />
                {t("template.link", {
                  orientation:
                    orientation === "portrait" ? t("template.portrait") : t("template.landscape"),
                  format: format.toUpperCase(),
                })}
              </a>
            </li>
          ))}
        </ul>
      </section>

      {canEdit || step === "live" || (step === "approval" && !open) ? (
        <MediaMessagesProvider
          extraMessages={{ cardArtwork: messages.cardArtwork, card: messages.card }}
        >
          <CardArtworkForm
            eventId={id}
            samples={samples}
            initial={submission?.status === "submitted" ? submission.config : null}
            replacing={submission?.status === "submitted"}
          />
        </MediaMessagesProvider>
      ) : null}
      {open ? (
        <MediaMessagesProvider extraMessages={{ cardArtwork: messages.cardArtwork }}>
          <WithdrawArtworkButton eventId={id} />
        </MediaMessagesProvider>
      ) : null}
    </>
  );
}
