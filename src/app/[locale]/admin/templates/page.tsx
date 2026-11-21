import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getMessages, getTranslations } from "next-intl/server";
import { z } from "zod";

import { EmptyState } from "@/components/empty-state";
import { MediaMessagesProvider } from "@/components/media/media-messages-provider";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { TemplateEditor } from "@/features/cards/components/template-editor";
import { TemplatePreview } from "@/features/cards/components/template-preview";
import { DEFAULT_CARD_DESIGN, STANDARD_CARD_TEMPLATE } from "@/features/cards/lib/template";
import { listCardTemplates } from "@/features/cards/queries";
import { getAdminTemplate, listTemplateOrganizers } from "@/features/cards/template-queries";
import { templateSample } from "@/features/cards/template-samples";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cardTemplates");
  return { title: t("title") };
}

const searchSchema = z.object({ edit: z.uuid().optional(), create: z.literal("1").optional() });

export default async function AdminTemplatesPage({
  searchParams,
}: PageProps<"/[locale]/admin/templates">) {
  const search = searchSchema.safeParse(await searchParams);
  if (!search.success) notFound();
  const { create, edit } = search.data;
  const templates = listCardTemplates();
  const t = await getTranslations("cardTemplates");
  const result = await templates;
  if (!result.ok) {
    const tErrors = await getTranslations("errors");
    return <EmptyState message={tErrors(result.code)} />;
  }
  if (edit || create) {
    const existing = edit ? await getAdminTemplate(edit) : null;
    if (edit && !existing) notFound();
    if (existing?.kind === "custom" && existing.status === "approved") notFound();
    const [fr, ar, frMessages, arMessages, organizers] = await Promise.all([
      templateSample("fr"),
      templateSample("ar"),
      getMessages({ locale: "fr" }),
      getMessages({ locale: "ar" }),
      create ? listTemplateOrganizers() : Promise.resolve(undefined),
    ]);
    const messages = await getMessages();
    return (
      <>
        <Link href="/admin/templates">{t("editor.back")}</Link>
        <PageHeader
          title={existing ? t("editor.editTitle", { name: existing.name }) : t("editor.create")}
        />
        {existing?.organizerName ? <p>{existing.organizerName}</p> : null}
        {organizers?.length === 0 ? <EmptyState message={t("editor.noOrganizers")} /> : null}
        <MediaMessagesProvider extraMessages={{ cardTemplates: messages.cardTemplates }}>
          <TemplateEditor
            key={existing?.id ?? "create"}
            id={existing?.id ?? null}
            organizerId={existing?.organizerId ?? null}
            name={existing?.name ?? ""}
            initial={
              existing?.config ??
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
      </>
    );
  }
  const sample = await templateSample();
  const standard = result.value.find((template) => template.kind === "standard");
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
            {result.value.map((template) => (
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
                {template.kind === "standard" || template.status === "draft" ? (
                  <Link
                    className="inline-flex min-h-11 items-center underline"
                    href={{ pathname: "/admin/templates", query: { edit: template.id } }}
                    aria-label={t("editor.editTitle", { name: template.name })}
                  >
                    {t("editor.edit")}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
        <section className="flex min-w-0 flex-col gap-3 rounded-lg bg-card p-tile">
          <h2 className="font-display text-h3 font-extrabold">{t("preview")}</h2>
          <TemplatePreview
            card={{ ...sample, template: standard?.config ?? STANDARD_CARD_TEMPLATE.config }}
            withQr={t("withQr")}
            withoutQr={t("withoutQr")}
          />
        </section>
      </div>
    </>
  );
}
