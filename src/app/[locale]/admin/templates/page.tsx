import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { cache } from "react";
import { z } from "zod";

import { MediaMessagesProvider } from "@/components/media/media-messages-provider";
import { getBriefForTemplate } from "@/features/cards/artwork-queries";
import {
  CreateTemplateView,
  CustomTemplateView,
  StandardTemplateView,
} from "@/features/cards/components/admin-templates/detail-view";
import { TemplatesListView } from "@/features/cards/components/admin-templates/list-view";
import { templatesParamsSchema } from "@/features/cards/lib/template-list";
import {
  getAdminTemplate,
  getStandardTemplate,
  listTemplateEvents,
  listTemplateOrganizers,
} from "@/features/cards/template-queries";
import type { Locale } from "@/lib/config";

const modeSchema = z.object({
  edit: z.uuid().optional().catch(undefined),
  create: z.literal("1").optional().catch(undefined),
  request: z.uuid().optional().catch(undefined),
});

const templateFor = cache((id: string, locale: Locale) => getAdminTemplate(id, locale));

/** Each template's tab says which one it is. */
export async function generateMetadata({
  searchParams,
}: PageProps<"/[locale]/admin/templates">): Promise<Metadata> {
  const t = await getTranslations("cardTemplates");
  const { edit, create } = modeSchema.parse(await searchParams);
  if (create) return { title: t("editor.create") };
  if (edit) {
    const template = await templateFor(edit, (await getLocale()) as Locale);
    if (template)
      return {
        title:
          template.kind === "standard" ? t("standard.title") : `${template.name} · ${t("title")}`,
      };
  }
  return { title: t("title") };
}

export default async function AdminTemplatesPage({
  searchParams,
}: PageProps<"/[locale]/admin/templates">) {
  const raw = await searchParams;
  const { edit, create, request } = modeSchema.parse(raw);
  const params = templatesParamsSchema.parse(raw);
  const locale = (await getLocale()) as Locale;
  const messages = await getMessages();
  const extra = { cardTemplates: messages.cardTemplates, cardArtwork: messages.cardArtwork };

  if (create) {
    const [organizers, brief] = await Promise.all([
      listTemplateOrganizers(),
      request ? getBriefForTemplate(request, locale) : Promise.resolve(null),
    ]);
    return (
      <MediaMessagesProvider extraMessages={extra}>
        <CreateTemplateView locale={locale} organizers={organizers} brief={brief} />
      </MediaMessagesProvider>
    );
  }

  if (edit) {
    const template = await templateFor(edit, locale);
    if (!template) notFound();
    if (template.kind === "standard") {
      const standard = await getStandardTemplate();
      if (!standard) notFound();
      return (
        <MediaMessagesProvider extraMessages={extra}>
          <StandardTemplateView
            template={template}
            standard={standard}
            locale={locale}
            done={params.done}
          />
        </MediaMessagesProvider>
      );
    }
    const events = template.organizerId
      ? await listTemplateEvents(template.organizerId, locale)
      : [];
    return (
      <MediaMessagesProvider extraMessages={extra}>
        <CustomTemplateView
          template={template}
          events={events}
          locale={locale}
          done={params.done}
        />
      </MediaMessagesProvider>
    );
  }

  return (
    <MediaMessagesProvider extraMessages={extra}>
      <TemplatesListView params={params} locale={locale} />
    </MediaMessagesProvider>
  );
}
