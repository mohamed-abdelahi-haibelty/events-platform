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
      <Card tone="primary" className="col-span-2 gap-3 p-5 lg:col-span-6">
        <Logo size={64} motion="idle" />
        <h1 className="font-display text-h1">{t("headline")}</h1>
        <p className="max-w-xl text-sm text-on-primary-muted">{t("intro")}</p>
      </Card>
      <div className="col-span-2 grid grid-cols-2 gap-2.5 lg:col-span-4 lg:gap-4">
        <Card tone="lime">
          <UserIcon aria-hidden className="size-5" />
          <h2 className="text-h3">{t("participants")}</h2>
          <p className="text-xs">{t("participantsHint")}</p>
        </Card>
        <Card tone="peach">
          <MicIcon aria-hidden className="size-5" />
          <h2 className="text-h3">{t("organisers")}</h2>
          <p className="text-xs">{t("organisersHint")}</p>
        </Card>
        <Card tone="sky">
          <StarIcon aria-hidden className="size-5" />
          <h2 className="text-h3">{t("sponsors")}</h2>
          <p className="text-xs">{t("sponsorsHint")}</p>
        </Card>
        <Card>
          <ShieldCheckIcon aria-hidden className="size-5" />
          <h2 className="text-h3">{t("privacy")}</h2>
          <p className="text-xs">{t("privacyHint")}</p>
        </Card>
      </div>
      <Card className="col-span-2">
        <h2 className="text-h3">{t("agencyTitle", { agency: AGENCY_NAME })}</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">{t("agencyBody")}</p>
        <Link href="/contact" className={buttonVariants({ size: "md" })}>
          <MailIcon aria-hidden />
          {t("contact")}
        </Link>
      </Card>
    </div>
  );
}
