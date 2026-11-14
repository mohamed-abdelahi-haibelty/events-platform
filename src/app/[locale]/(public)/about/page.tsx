import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { MailIcon, MicIcon, ShieldCheckIcon, StarIcon, UserIcon } from "lucide-react";

import { Logo } from "@/components/logo";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { AGENCY_NAME } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.about");
  return { title: t("title") };
}

export default async function AboutPage() {
  const t = await getTranslations("pages.about");
  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-6 lg:gap-4">
      <Card
        tone="primary"
        className="col-span-2 gap-3 p-5 lg:col-span-6 lg:min-h-68 lg:flex-row-reverse lg:items-center lg:justify-between lg:gap-10 lg:rounded-xl lg:p-10"
      >
        <Logo size={64} motion="idle" className="shrink-0 lg:[&_svg]:h-auto lg:[&_svg]:w-40" />
        <div className="flex flex-col gap-3">
          <h1 className="max-w-xl font-display text-h1 lg:max-w-lg lg:text-5xl">{t("headline")}</h1>
          <p className="text-sm text-on-primary-muted lg:text-lg">{t("intro")}</p>
        </div>
      </Card>
      <div className="col-span-2 grid grid-cols-2 gap-2.5 lg:col-span-6 lg:grid-cols-4 lg:gap-4">
        <Card tone="lime">
          <UserIcon aria-hidden className="size-5" />
          <h2 className="font-display text-h3 lg:text-lg lg:leading-tight">{t("participants")}</h2>
          <p className="text-xs lg:hidden">{t("participantsHint")}</p>
          <p className="hidden text-sm lg:block">{t("participantsDesktop")}</p>
        </Card>
        <Card tone="peach">
          <MicIcon aria-hidden className="size-5" />
          <h2 className="font-display text-h3 lg:text-lg lg:leading-tight">{t("organisers")}</h2>
          <p className="text-xs lg:hidden">{t("organisersHint")}</p>
          <p className="hidden text-sm lg:block">{t("organisersDesktop")}</p>
        </Card>
        <Card tone="sky">
          <StarIcon aria-hidden className="size-5" />
          <h2 className="font-display text-h3 lg:text-lg lg:leading-tight">{t("sponsors")}</h2>
          <p className="text-xs lg:hidden">{t("sponsorsHint")}</p>
          <p className="hidden text-sm lg:block">{t("sponsorsDesktop")}</p>
        </Card>
        <Card>
          <ShieldCheckIcon aria-hidden className="size-5" />
          <h2 className="font-display text-h3 lg:text-lg lg:leading-tight">{t("privacy")}</h2>
          <p className="text-xs lg:hidden">{t("privacyHint")}</p>
          <p className="hidden text-sm lg:block">{t("privacyDesktop")}</p>
        </Card>
      </div>
      <Card className="col-span-2 lg:col-span-6 lg:flex-row lg:items-center lg:justify-between lg:p-7">
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-h3 lg:text-h2">
            {t("agencyTitle", { agency: AGENCY_NAME })}
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground lg:hidden">
            {t("agencyBody")}
          </p>
          <p className="hidden text-sm text-muted-foreground lg:block">{t("agencyDesktop")}</p>
        </div>
        <Link href="/contact" className={buttonVariants({ size: "md" })}>
          <MailIcon aria-hidden />
          {t("contact")}
        </Link>
      </Card>
    </div>
  );
}
