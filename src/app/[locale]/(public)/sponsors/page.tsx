import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { CalendarSearchIcon, MailIcon, MessagesSquareIcon, ShieldCheckIcon } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { Link } from "@/lib/i18n/navigation";
import { buildMetadata } from "@/lib/seo/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sponsors.landing");
  return buildMetadata({
    title: t("metaTitle"),
    description: t("metaDescription"),
    path: "/sponsors",
    locale: await getLocale(),
  });
}

/** How sponsors find events seeking support and reach their organizers (static). */
export default async function SponsorsPage() {
  const t = await getTranslations("sponsors.landing");
  const steps = [
    { icon: CalendarSearchIcon, title: t("step1Title"), body: t("step1Body"), tone: "lime" },
    { icon: MailIcon, title: t("step2Title"), body: t("step2Body"), tone: "peach" },
    { icon: MessagesSquareIcon, title: t("step3Title"), body: t("step3Body"), tone: "sky" },
  ] as const;
  const calendar = { pathname: "/events", query: { sponsors: "1" } } as const;
  return (
    <div className="flex flex-col gap-2.5 lg:gap-4">
      <Card tone="primary" className="gap-3 p-5 lg:rounded-xl lg:p-10">
        <h1 className="max-w-2xl font-display text-h1 lg:text-hero">{t("title")}</h1>
        <p className="max-w-2xl text-sm text-on-primary-muted lg:text-lg">{t("intro")}</p>
        <Link
          href={calendar}
          className={buttonVariants({
            variant: "secondary",
            className:
              "h-auto min-h-12 w-full py-3 text-center whitespace-normal sm:w-auto sm:self-start",
          })}
        >
          {t("cta")}
        </Link>
      </Card>
      <section aria-labelledby="sponsor-steps" className="flex flex-col gap-2.5">
        <h2 id="sponsor-steps" className="font-display text-h2">
          {t("stepsTitle")}
        </h2>
        <ol className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:gap-4">
          {steps.map(({ icon: Icon, title, body, tone }) => (
            <li key={title} className="flex">
              <Card tone={tone} className="flex-1 gap-2 lg:p-5">
                <Icon aria-hidden className="size-6" />
                <h3 className="font-display text-h3">{title}</h3>
                <p className="text-small">{body}</p>
              </Card>
            </li>
          ))}
        </ol>
      </section>
      <Card className="gap-2 lg:p-5">
        <ShieldCheckIcon aria-hidden className="size-6" />
        <h2 className="font-display text-h3">{t("privacyTitle")}</h2>
        <p className="text-small">{t("privacyBody")}</p>
      </Card>
    </div>
  );
}
