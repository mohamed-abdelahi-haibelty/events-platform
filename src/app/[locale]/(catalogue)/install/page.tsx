import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { BellIcon, GlobeIcon, MonitorIcon, SmartphoneIcon, WifiOffIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Logo } from "@/components/logo";
import { buttonVariants } from "@/components/ui/button-variants";
import { InstallGuideTabs } from "@/features/install/components/install-guide-tabs";
import { getInstallLabels } from "@/features/install/lib/labels";
import { getPathname } from "@/lib/i18n/navigation";
import { qrPath } from "@/lib/qr/matrix";
import { absoluteUrl, buildMetadata } from "@/lib/seo/metadata";

/** The step rows' tones, in the design's order. */
const STEP_TONES = ["bg-brand-peach", "bg-brand-sky", "bg-brand-lime"] as const;

/** One platform's steps on desktop: numbered rows in accent tones. */
function PhoneSteps({ title, steps }: { title: string; steps: readonly string[] }) {
  return (
    <section className="flex flex-col gap-3 rounded-3xl bg-card p-5.5">
      <h2 className="flex items-center gap-2.5 font-display text-h2">
        <SmartphoneIcon aria-hidden className="size-5.5" />
        {title}
      </h2>
      <ol className="flex flex-col gap-3">
        {steps.map((step, index) => (
          <li
            key={step}
            className={`flex items-center gap-3 rounded-lg p-2.5 text-sm font-medium ${STEP_TONES[index % STEP_TONES.length]}`}
          >
            <span
              aria-hidden
              className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-primary font-display font-extrabold text-brand-lime"
            >
              {index + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Feature({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <div className="flex items-center gap-3.5 rounded-3xl bg-card px-5 py-4.5 [&_svg]:size-5.5 [&_svg]:shrink-0">
      {icon}
      <p className="flex flex-col">
        <span className="font-display font-extrabold">{title}</span>
        <span className="text-small text-muted-foreground">{body}</span>
      </p>
    </div>
  );
}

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
  const href = getPathname({ locale, href: "/install" });
  const qr = qrPath(absoluteUrl(href));
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-5 lg:max-w-none lg:gap-4">
      {/* Phones: a lime header above the guide for this device. Desktops: an ink hero with
          a code that opens this guide on the phone, where the app is installed. */}
      <header className="flex items-center gap-4 rounded-lg bg-brand-lime p-5 text-foreground lg:justify-between lg:gap-10 lg:rounded-[28px] lg:bg-primary lg:p-8 lg:text-primary-foreground">
        <Logo variant="celebrate" size={54} className="shrink-0 lg:hidden" />
        <div className="lg:ps-0.5">
          <h1 className="font-display text-h1 lg:text-hero">{t("title")}</h1>
          <p className="mt-1 text-sm lg:mt-3 lg:text-[17px] lg:font-medium lg:text-on-primary-muted">
            {t("intro")}
          </p>
        </div>
        <div className="hidden shrink-0 items-center gap-4.5 lg:flex">
          <svg
            role="img"
            aria-label={t("scanLabel")}
            viewBox={`0 0 ${qr.size} ${qr.size}`}
            className="size-44.5 rounded-3xl bg-white p-3 text-foreground"
            shapeRendering="crispEdges"
          >
            <path d={qr.path} fill="currentColor" />
          </svg>
          <p className="flex w-42 flex-col gap-1">
            <span className="font-display text-lg leading-tight font-extrabold">
              {t("scanTitle")}
            </span>
            <span className="text-small font-medium text-on-primary-muted">{t("scanBody")}</span>
          </p>
        </div>
      </header>
      <div className="hidden grid-cols-2 gap-4 lg:grid">
        <PhoneSteps title={t("ios")} steps={[t("iosSharePhone"), t("iosAdd"), t("iosConfirm")]} />
        <PhoneSteps title={t("android")} steps={[t("androidStep")]} />
      </div>
      <div className="hidden grid-cols-3 gap-4 lg:grid">
        <Feature
          icon={<WifiOffIcon aria-hidden />}
          title={t("featureOfflineTitle")}
          body={t("featureOfflineBody")}
        />
        <Feature
          icon={<BellIcon aria-hidden />}
          title={t("featureRemindersTitle")}
          body={t("featureRemindersBody")}
        />
        <Feature
          icon={<GlobeIcon aria-hidden />}
          title={t("featureLanguagesTitle")}
          body={t("featureLanguagesBody")}
        />
      </div>
      <p className="hidden items-start gap-3 rounded-3xl bg-card px-5 py-4.5 text-sm lg:flex">
        <MonitorIcon aria-hidden className="mt-0.5 size-5 shrink-0" />
        <span>
          <span className="font-bold">{t("desktop")}</span> · {t("desktopStep")}
        </span>
      </p>
      <div className="lg:hidden">
        <InstallGuideTabs
          href={href}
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
      </div>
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
