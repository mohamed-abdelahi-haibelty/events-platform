import { CheckIcon, LockIcon, XIcon } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { RegistrationCard } from "@/features/cards/components/registration-card";
import { STANDARD_CARD_TEMPLATE } from "@/features/cards/lib/template";
import { type CardView, listCardTemplates } from "@/features/cards/queries";
import { DEFAULT_TIME_ZONE } from "@/lib/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cardTemplates");
  return { title: t("title") };
}

/** A fixed sample date (20 November, 21:00) so the preview never depends on today. */
const SAMPLE_STARTS_AT = new Date("2026-11-20T21:00:00Z");

/**
 * Card templates, read-only: the standard template, which fields it shows and a live
 * preview with sample data, with and without the QR option. Custom templates (with
 * their editing and approval) come with the paid card option.
 */
export default async function AdminTemplatesPage() {
  const result = await listCardTemplates();
  if (!result.ok) {
    const tErrors = await getTranslations("errors");
    return <EmptyState message={tErrors(result.code)} />;
  }
  const t = await getTranslations("cardTemplates");
  const templates = result.value;
  const standard = templates.find((template) => template.kind === "standard");
  const config = standard?.config ?? STANDARD_CARD_TEMPLATE.config;
  const sample: CardView = {
    checkedInAt: null,
    state: "valid",
    qrToken: null,
    firstName: t("sample.firstName"),
    lastName: t("sample.lastName"),
    reference: "3E4F-5A6B",
    registeredAt: SAMPLE_STARTS_AT,
    cancelledAt: null,
    event: {
      slug: "sample",
      title: t("sample.title"),
      typeName: t("sample.type"),
      isFree: true,
      priceText: null,
      startsAt: SAMPLE_STARTS_AT,
      endsAt: SAMPLE_STARTS_AT,
      timeZone: DEFAULT_TIME_ZONE,
      venue: t("sample.venue"),
      isOnline: false,
      coverPublicId: null,
    },
    organizer: { name: t("sample.organizer"), logoPublicId: null },
    template: config,
  };
  const fields = [
    { label: t("field.qr"), state: "always" },
    { label: t("field.name"), state: "always" },
    { label: t("field.reference"), state: "always" },
    { label: t("field.event"), state: "always" },
    { label: t("field.organizerLogo"), state: config.logoSlots.organizer ? "shown" : "hidden" },
    { label: t("field.platformLogo"), state: config.logoSlots.platform ? "shown" : "hidden" },
  ] as const;
  const states = {
    always: { icon: LockIcon, label: t("always") },
    shown: { icon: CheckIcon, label: t("shown") },
    hidden: { icon: XIcon, label: t("hidden") },
  } as const;

  return (
    <>
      <PageHeader title={t("title")} />
      <p className="text-small text-muted-foreground">{t("intro")}</p>
      <div className="grid gap-gutter lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="flex flex-col gap-gutter">
          <section className="flex flex-col gap-3 rounded-lg bg-card p-tile">
            <h2 className="font-display text-h3 font-extrabold">{t("list")}</h2>
            <ul className="flex flex-col gap-2">
              {templates.map((template) => (
                <li
                  key={template.id}
                  className="flex items-center gap-3 rounded-md bg-muted p-3"
                  data-template={template.kind}
                >
                  <span aria-hidden className="size-10 shrink-0 rounded-sm bg-brand-lime" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{template.name}</span>
                    {template.kind === "standard" ? (
                      <span className="block text-small text-muted-foreground">
                        {t("standardScope")}
                      </span>
                    ) : null}
                  </span>
                  <StatusBadge
                    status={template.status === "approved" ? "approved" : "draft"}
                    label={template.status === "approved" ? t("approved") : t("draft")}
                  />
                </li>
              ))}
            </ul>
          </section>
          <section className="flex flex-col gap-3 rounded-lg bg-card p-tile">
            <h2 className="font-display text-h3 font-extrabold">{t("fields")}</h2>
            <dl className="flex flex-col gap-2.5">
              {fields.map((field) => {
                const { icon: Icon, label } = states[field.state];
                return (
                  <div key={field.label} className="flex items-center justify-between gap-3">
                    <dt className="font-medium">{field.label}</dt>
                    <dd className="flex items-center gap-1.5 text-small font-bold text-muted-foreground">
                      <Icon aria-hidden className="size-4" />
                      {label}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        </div>
        <section
          className="flex flex-col gap-3 rounded-lg bg-card p-tile"
          data-testid="template-preview"
        >
          <h2 className="font-display text-h3 font-extrabold">{t("preview")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <figure className="flex flex-col gap-2">
              <figcaption className="text-small font-bold">{t("withQr")}</figcaption>
              <RegistrationCard card={{ ...sample, qrToken: "v1.sample.preview" }} />
            </figure>
            <figure className="flex flex-col gap-2">
              <figcaption className="text-small font-bold">{t("withoutQr")}</figcaption>
              <RegistrationCard card={{ ...sample, state: "no_qr" }} />
            </figure>
          </div>
        </section>
      </div>
    </>
  );
}
