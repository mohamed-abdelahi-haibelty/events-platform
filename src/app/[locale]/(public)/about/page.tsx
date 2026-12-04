import { buildMetadata } from "@/lib/seo/metadata";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { MailIcon, MicIcon, ShieldCheckIcon, StarIcon, UserIcon } from "lucide-react";

import { Logo } from "@/components/logo";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button-variants";
import { AGENCY_NAME } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.about");
  return buildMetadata({
    title: t("title"),
    description: t("intro"),
    path: "/about",
    locale: await getLocale(),
  });
}

export default async function AboutPage() {
  const t = await getTranslations("pages.about");
  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-6 lg:gap-4">
      <Card
        tone="primary"
        className="col-span-2 gap-3 p-5 lg:col-span-6 lg:min-h-68 lg:flex-row-reverse lg:items-center lg:justify-between lg:gap-7 lg:rounded-[28px] lg:p-10"
      >
        <Logo size={68} motion="idle" className="shrink-0 lg:[&_svg]:h-auto lg:[&_svg]:w-42.5" />
        <div className="flex flex-col gap-3">
          <h1 className="max-w-xl font-display text-h1 lg:max-w-lg lg:text-hero">
            {t("headline")}
          </h1>
          <p className="text-sm text-on-primary-muted lg:text-[17px] lg:font-medium">
            {t("intro")}
          </p>
        </div>
      </Card>
      <div className="col-span-2 grid grid-cols-2 gap-2.5 lg:col-span-6 lg:grid-cols-4 lg:gap-4">
        <Card tone="lime" className="lg:gap-2 lg:p-5">
          <UserIcon aria-hidden className="size-5.5 lg:size-6.5" />
          <h2 className="font-display text-h3 lg:text-lg lg:leading-tight lg:font-bold">
            {t("participants")}
          </h2>
          <p className="text-xs lg:hidden">{t("participantsHint")}</p>
          <p className="hidden text-sm lg:block">{t("participantsDesktop")}</p>
        </Card>
        <Card tone="peach" className="lg:gap-2 lg:p-5">
          <MicIcon aria-hidden className="size-5.5 lg:size-6.5" />
          <h2 className="font-display text-h3 lg:text-lg lg:leading-tight lg:font-bold">
            {t("organisers")}
          </h2>
          <p className="text-xs lg:hidden">{t("organisersHint")}</p>
          <p className="hidden text-sm lg:block">{t("organisersDesktop")}</p>
        </Card>
        <Card tone="sky" className="lg:gap-2 lg:p-5">
          <StarIcon aria-hidden className="size-5.5 lg:size-6.5" />
          <h2 className="font-display text-h3 lg:text-lg lg:leading-tight lg:font-bold">
            {t("sponsors")}
          </h2>
          <p className="text-xs lg:hidden">{t("sponsorsHint")}</p>
          <p className="hidden text-sm lg:block">{t("sponsorsDesktop")}</p>
        </Card>
        <Card className="lg:gap-2 lg:p-5">
          <ShieldCheckIcon aria-hidden className="size-5.5 lg:size-6.5" />
          <h2 className="font-display text-h3 lg:text-lg lg:leading-tight lg:font-bold">
            {t("privacy")}
          </h2>
          <p className="text-xs lg:hidden">{t("privacyHint")}</p>
          <p className="hidden text-sm lg:block">{t("privacyDesktop")}</p>
        </Card>
      </div>
      <Card className="col-span-2 lg:col-span-6 lg:flex-row lg:items-center lg:justify-between lg:gap-5 lg:rounded-xl lg:p-7">
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-h3 lg:text-tile">
            {t("agencyTitle", { agency: AGENCY_NAME })}
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground lg:hidden">
            {t("agencyBody")}
          </p>
          <p className="hidden text-muted-foreground lg:block lg:text-body lg:leading-[1.6]">
            {t("agencyDesktop")}
          </p>
        </div>
        <Link
          href="/contact"
          className={`${buttonVariants({ size: "md" })} lg:h-11 lg:px-4 lg:text-sm lg:font-bold`}
        >
          <MailIcon aria-hidden />
          {t("contact")}
        </Link>
      </Card>
    </div>
  );
}
