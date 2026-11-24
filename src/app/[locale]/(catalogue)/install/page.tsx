import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { Logo } from "@/components/logo";
import { buttonVariants } from "@/components/ui/button-variants";
import { InstallGuideTabs } from "@/features/install/components/install-guide-tabs";
import { getInstallLabels } from "@/features/install/lib/labels";
import { getPathname } from "@/lib/i18n/navigation";
import { buildMetadata } from "@/lib/seo/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = await getTranslations("install");
  return buildMetadata({ title: t("title"), description: t("intro"), locale, path: "/install" });
}

export default async function InstallPage() {
  const locale = await getLocale();
  const t = await getTranslations("install");
  const faq = [
    [t("storageQuestion"), t("storageAnswer")],
    [t("storeQuestion"), t("storeAnswer")],
    [t("removeQuestion"), t("removeAnswer")],
  ];
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-5">
      <header className="flex items-center gap-4 rounded-lg bg-brand-lime p-5 text-foreground">
        <Logo variant="celebrate" size={54} className="shrink-0" />
        <div>
          <h1 className="font-display text-h1">{t("title")}</h1>
          <p className="mt-1 text-sm">{t("intro")}</p>
        </div>
      </header>
      <InstallGuideTabs
        href={getPathname({ locale, href: "/install" })}
        buttonClasses={{
          install: buttonVariants({ className: "mt-3" }),
          copy: buttonVariants({ variant: "secondary" }),
        }}
        labels={{
          ...(await getInstallLabels()),
          platforms: t("platforms"),
          android: t("android"),
          ios: t("ios"),
          desktop: t("desktop"),
          inApp: t("inApp"),
          androidStep: t("androidStep"),
          desktopStep: t("desktopStep"),
          appAlreadyInstalled: t("appAlreadyInstalled"),
        }}
      />
      <section className="grid gap-3 rounded-lg bg-card p-4">
        <h2 className="font-display text-h2">{t("faq")}</h2>
        <dl className="grid gap-3">
          {faq.map(([question, answer]) => (
            <div key={question}>
              <dt className="font-semibold">{question}</dt>
              <dd className="mt-1 text-sm text-muted-foreground">{answer}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
