import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { z } from "zod";

import { NextIntlClientProvider } from "next-intl";

import { EmptyState } from "@/components/empty-state";
import { MediaMessagesProvider } from "@/components/media/media-messages-provider";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { AdminTemplateReview } from "@/features/cards/components/admin-template-review";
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
  const sample = await templateSample();
  const { standard, templates, next } = result.value;
  return (
    <>
      <PageHeader title={t("title")} />
      <p className="text-small text-muted-foreground">{t("intro")}</p>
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
