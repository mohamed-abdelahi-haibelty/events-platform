import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button-variants";
import { SupportRequestForm } from "@/features/support/components/support-request-form";
import { getSupportLabels } from "@/features/support/components/support-labels";
import { SUPPORT_KINDS } from "@/features/support/lib/status";
import { getSupportRequestForm } from "@/features/support/queries";
import type { Locale } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("support.form");
  return { title: t("title"), robots: { index: false } };
}

const querySchema = z.object({
  kind: z.enum(SUPPORT_KINDS).optional().catch(undefined),
  event: z.uuid().optional().catch(undefined),
});

/** The request form; `?event=` preselects one of the organizer's events. */
export default async function NewSupportRequestPage({
  searchParams,
}: PageProps<"/[locale]/organizer/support/new">) {
  const query = querySchema.parse(await searchParams);
  const locale = (await getLocale()) as Locale;
  const data = await getSupportRequestForm(locale);
  if (!data) notFound();
  const t = await getTranslations("support.form");
  const { kinds } = await getSupportLabels();
  const eventId = data.events.some((event) => event.id === query.event) ? query.event : null;
  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/organizer/support"
        className={cn(buttonVariants({ variant: "icon" }), "bg-card")}
        aria-label={t("back")}
      >
        <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
      </Link>
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-h1">{t("title")}</h1>
        <p className="text-small text-muted-foreground">{t("intro")}</p>
      </div>
      <Card className="p-4 lg:max-w-3xl lg:p-6">
        <FormMessagesProvider>
          <SupportRequestForm
            organizerId={data.organizerId}
            contacts={{ email: data.email, phone: data.phone }}
            events={data.events}
            defaults={{ kind: query.kind ?? null, eventId: eventId ?? null }}
            labels={{
              kind: t("kind"),
              kinds,
              event: t("event"),
              noEvent: t("noEvent"),
              message: t("message"),
              messageHint: t("messageHint"),
              contactMethod: t("contactMethod"),
              byEmail: t("byEmail"),
              byPhone: t("byPhone"),
              contactEmail: t("contactEmail"),
              contactPhone: t("contactPhone"),
              preferredTime: t("preferredTime"),
              preferredTimeHint: t("preferredTimeHint"),
              submit: t("submit"),
              sending: t("sending"),
              successTitle: t("successTitle"),
              successBody: t("successBody"),
              toList: t("toList"),
            }}
          />
        </FormMessagesProvider>
      </Card>
    </div>
  );
}
