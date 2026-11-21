import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { z } from "zod";

import { NextIntlClientProvider } from "next-intl";

import { EmptyState } from "@/components/empty-state";
import { MediaMessagesProvider } from "@/components/media/media-messages-provider";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { listArtworkSubmissions } from "@/features/cards/artwork-queries";
import { AdminTemplateReview } from "@/features/cards/components/admin-template-review";
import { CreateTemplateFromArtwork } from "@/features/cards/components/create-template-from-artwork";
import { TemplateEditor } from "@/features/cards/components/template-editor";
import { TemplatePreview } from "@/features/cards/components/template-preview";
import { DEFAULT_CARD_DESIGN } from "@/features/cards/lib/template";
import {
  getAdminTemplate,
  listCardTemplates,
  listTemplateEvents,
  listTemplateOrganizers,
} from "@/features/cards/template-queries";
import { templateSample } from "@/features/cards/template-samples";
import type { Locale } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cardTemplates");
  return { title: t("title") };
}

const searchSchema = z.object({
  edit: z.uuid().optional(),
  create: z.literal("1").optional(),
  after: z.uuid().optional(),
});

export default async function AdminTemplatesPage({
  searchParams,
}: PageProps<"/[locale]/admin/templates">) {
  const search = searchSchema.safeParse(await searchParams);
  if (!search.success) notFound();
  const { create, edit, after } = search.data;
  const t = await getTranslations("cardTemplates");
  if (edit || create) {
    const existing = edit ? await getAdminTemplate(edit) : null;
    if (edit && !existing) notFound();
    const locale = (await getLocale()) as Locale;
    const pending = existing?.review?.status === "pending";
    const locked = pending || (existing?.status === "approved" && existing.kind === "custom");
    // Artwork designs come from an organizer's file and are not edited in the form.
    const artworkDraft = !locked && existing?.config?.version === 2;
    const eventOptions =
      existing?.organizerId && !pending
        ? listTemplateEvents(existing.organizerId, locale)
        : Promise.resolve([]);
    if ((locked || artworkDraft) && existing) {
      const [sample, events, messages] = await Promise.all([
        templateSample(locale),
        eventOptions,
        getMessages(),
      ]);
      return (
        <>
          <Link className="inline-flex min-h-11 items-center underline" href="/admin/templates">
            {t("editor.back")}
          </Link>
          <PageHeader title={existing.name} />
          <p>{existing.organizerName}</p>
          {existing.review?.status === "changes_requested" ? (
            <div className="rounded-lg bg-muted p-tile">
              <p className="font-bold">{t("review.changesRequested")}</p>
              <p dir="auto" className="wrap-anywhere">
                {existing.review.comment}
              </p>
            </div>
          ) : null}
          {pending ? (
            <p role="status">{t("review.pending")}</p>
          ) : artworkDraft ? (
            <section className="grid gap-3 rounded-lg bg-card p-tile">
              <h2 className="font-display text-h3 font-extrabold">{t("review.title")}</h2>
              <NextIntlClientProvider
                messages={{
                  cardTemplates: messages.cardTemplates,
                  boundary: messages.boundary,
                  forms: messages.forms,
                  validation: messages.validation,
                }}
              >
                <AdminTemplateReview
                  approved={false}
                  templateId={existing.id}
                  events={events}
                  recentEvent={existing.review?.eventId}
                />
              </NextIntlClientProvider>
            </section>
          ) : (
            <section className="grid gap-3 rounded-lg bg-card p-tile">
              <h2 className="font-display text-h3 font-extrabold">{t("review.assignment")}</h2>
              <NextIntlClientProvider
                messages={{
                  cardTemplates: messages.cardTemplates,
                  boundary: messages.boundary,
                  forms: messages.forms,
                  validation: messages.validation,
                }}
              >
                <AdminTemplateReview
                  approved
                  templateId={existing.id}
                  events={events.filter((event) => event.templateId !== existing.id)}
                />
              </NextIntlClientProvider>
            </section>
          )}
          {existing.config ? (
            <section className="grid min-w-0 gap-3 rounded-lg bg-card p-tile">
              <h2 className="font-display text-h3 font-extrabold">{t("preview")}</h2>
              <TemplatePreview
                card={{ ...sample, template: existing.config }}
                withQr={t("withQr")}
                withoutQr={t("withoutQr")}
              />
            </section>
          ) : null}
        </>
      );
    }
    const [fr, ar, frMessages, arMessages, organizers] = await Promise.all([
      templateSample("fr"),
      templateSample("ar"),
      getMessages({ locale: "fr" }),
      getMessages({ locale: "ar" }),
      create ? listTemplateOrganizers() : Promise.resolve(undefined),
    ]);
    const [messages, events] = await Promise.all([getMessages(), eventOptions]);
    return (
      <>
        <Link className="inline-flex min-h-11 items-center underline" href="/admin/templates">
          {t("editor.back")}
        </Link>
        <PageHeader
          title={existing ? t("editor.editTitle", { name: existing.name }) : t("editor.create")}
        />
        {existing?.organizerName ? <p>{existing.organizerName}</p> : null}
        {existing?.review?.status === "changes_requested" ? (
          <div className="rounded-lg bg-muted p-tile">
            <p className="font-bold">{t("review.changesRequested")}</p>
            <p dir="auto" className="wrap-anywhere">
              {existing.review.comment}
            </p>
          </div>
        ) : null}
        {organizers?.length === 0 ? <EmptyState message={t("editor.noOrganizers")} /> : null}
        <MediaMessagesProvider extraMessages={{ cardTemplates: messages.cardTemplates }}>
          <TemplateEditor
            key={existing?.id ?? "create"}
            id={existing?.id ?? null}
            organizerId={existing?.organizerId ?? null}
            name={existing?.name ?? ""}
            initial={
              (existing?.config?.version === 1 ? existing.config : null) ??
              (existing?.kind === "standard"
                ? { ...DEFAULT_CARD_DESIGN, kind: "standard", showAgencyLogo: true }
                : DEFAULT_CARD_DESIGN)
            }
            {...(organizers ? { organizers } : {})}
            samples={{
              fr: { card: fr, messages: { card: frMessages.card } },
              ar: { card: ar, messages: { card: arMessages.card } },
            }}
          />
        </MediaMessagesProvider>
        {existing?.kind === "custom" ? (
          <section className="grid gap-3 rounded-lg bg-card p-tile">
            <h2 className="font-display text-h3 font-extrabold">{t("review.title")}</h2>
            <NextIntlClientProvider
              messages={{
                cardTemplates: messages.cardTemplates,
                boundary: messages.boundary,
                forms: messages.forms,
                validation: messages.validation,
              }}
            >
              <AdminTemplateReview
                approved={false}
                templateId={existing.id}
                events={events}
                recentEvent={existing.review?.eventId}
              />
            </NextIntlClientProvider>
          </section>
        ) : null}
      </>
    );
  }
  const result = await listCardTemplates(after);
  if (!result.ok) {
    const tErrors = await getTranslations("errors");
    return <EmptyState message={tErrors(result.code)} />;
  }
  const locale = (await getLocale()) as Locale;
  const [sample, requests, messages] = await Promise.all([
    templateSample(),
    listArtworkSubmissions(locale),
    getMessages(),
  ]);
  const tArtwork = await getTranslations("cardArtwork");
  const { standard, templates, next } = result.value;
  const warnings = { no_bleed: tArtwork("file.noBleed") };
  return (
    <>
      <PageHeader title={t("title")} />
      <p className="text-small text-muted-foreground">{t("intro")}</p>
      <section
        className="flex min-w-0 flex-col gap-3 rounded-lg bg-card p-tile"
        aria-labelledby="artwork-requests"
        data-testid="artwork-requests"
      >
        <h2 id="artwork-requests" className="font-display text-h3 font-extrabold">
          {tArtwork("admin.title")}
        </h2>
        {requests.length === 0 ? (
          <p className="text-small text-muted-foreground">{tArtwork("admin.empty")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {requests.map((request) => (
              <li
                key={request.id}
                className="grid gap-1 rounded-md bg-muted p-3"
                data-kind={request.kind}
              >
                <p className="font-bold wrap-anywhere">
                  {request.eventTitle} · <bdi>{request.organizerName}</bdi>
                </p>
                <p className="text-small">
                  {request.kind === "artwork" ? tArtwork("admin.artwork") : tArtwork("admin.brief")}
                  {" · "}
                  {request.status === "submitted"
                    ? tArtwork("admin.submitted")
                    : tArtwork("admin.inProgress")}
                </p>
                {request.kind === "artwork" && request.config ? (
                  <>
                    <p className="text-small">
                      {tArtwork("admin.file", {
                        width: String(request.width),
                        height: String(request.height),
                        format: request.format ?? "",
                        size: ((request.bytes ?? 0) / 1048576).toFixed(1),
                      })}
                    </p>
                    <p className="text-small">
                      {request.check?.warnings.length
                        ? request.check.warnings
                            .map((warning) => warnings[warning as keyof typeof warnings] ?? warning)
                            .join(" · ")
                        : tArtwork("admin.checksPassed")}
                    </p>
                  </>
                ) : null}
                {request.brief ? (
                  <p className="text-small wrap-anywhere" dir="auto">
                    {tArtwork("admin.briefLine", {
                      first: request.brief.colors[0],
                      second: request.brief.colors[1],
                      note: request.brief.note || "—",
                    })}
                  </p>
                ) : null}
                {request.templateId ? (
                  <Link
                    className="inline-flex min-h-11 w-fit items-center underline"
                    href={{ pathname: "/admin/templates", query: { edit: request.templateId } }}
                  >
                    {tArtwork("admin.openTemplate")}
                  </Link>
                ) : request.kind === "artwork" ? (
                  <NextIntlClientProvider
                    messages={{
                      cardArtwork: messages.cardArtwork,
                      boundary: messages.boundary,
                      forms: messages.forms,
                      validation: messages.validation,
                    }}
                  >
                    <CreateTemplateFromArtwork submissionId={request.id} />
                  </NextIntlClientProvider>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="grid items-start gap-gutter lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <section className="flex min-w-0 flex-col gap-3 rounded-lg bg-card p-tile">
          <h2 className="font-display text-h3 font-extrabold">{t("list")}</h2>
          <Link
            className="inline-flex min-h-11 w-fit items-center font-bold underline"
            href={{
              pathname: "/admin/templates",
              query: { create: "1" },
            }}
          >
            {t("editor.create")}
          </Link>
          <ul className="flex flex-col gap-2">
            {templates.map((template) => (
              <li
                key={template.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted p-3"
                data-template={template.kind}
              >
                <span className="min-w-0 font-bold wrap-anywhere">{template.name}</span>
                <StatusBadge
                  status={template.status}
                  label={template.status === "approved" ? t("approved") : t("draft")}
                />
                <Link
                  className="inline-flex min-h-11 items-center underline"
                  href={{ pathname: "/admin/templates", query: { edit: template.id } }}
                  aria-label={t("editor.openTitle", { name: template.name })}
                >
                  {t("editor.open")}
                </Link>
              </li>
            ))}
          </ul>
          {after || next ? (
            <nav className="flex flex-wrap gap-3" aria-label={t("list")}>
              {after ? (
                <Link
                  className="inline-flex min-h-11 items-center underline"
                  href="/admin/templates"
                >
                  {t("first")}
                </Link>
              ) : null}
              {next ? (
                <Link
                  className="inline-flex min-h-11 items-center underline"
                  href={{ pathname: "/admin/templates", query: { after: next } }}
                >
                  {t("more")}
                </Link>
              ) : null}
            </nav>
          ) : null}
        </section>
        <section className="flex min-w-0 flex-col gap-3 rounded-lg bg-card p-tile">
          <h2 className="font-display text-h3 font-extrabold">{t("preview")}</h2>
          <TemplatePreview
            card={{ ...sample, template: standard }}
            withQr={t("withQr")}
            withoutQr={t("withoutQr")}
          />
        </section>
      </div>
    </>
  );
}
