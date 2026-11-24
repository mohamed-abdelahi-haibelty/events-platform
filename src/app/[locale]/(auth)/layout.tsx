import { ArrowLeftIcon, CheckIcon, QrCodeIcon, ShieldCheckIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "@/components/language-switcher";
import { BrandLogo } from "@/components/brand-logo";
import { Logo } from "@/components/logo";
import { MainContent } from "@/components/shell/main-content";
import { buttonVariants } from "@/components/ui/button-variants";
import { Link } from "@/lib/i18n/navigation";

export default async function AuthLayout({ children }: LayoutProps<"/[locale]">) {
  const t = await getTranslations("actions");
  const auth = await getTranslations("auth");
  const common = await getTranslations("common");
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col lg:max-w-none lg:flex-row lg:gap-8 lg:p-4">
      <aside className="hidden min-h-full w-1/2 shrink-0 flex-col justify-between rounded-[28px] bg-primary p-10 text-primary-foreground lg:flex">
        <Link
          href="/"
          className="rounded-sm focus-visible:ring-2 focus-visible:ring-primary-foreground"
        >
          <BrandLogo label={common("appName")} />
        </Link>
        <div className="flex flex-col gap-5">
          <Logo size={132} motion="idle" />
          <h2 className="font-display text-5xl leading-none font-extrabold tracking-tight">
            {auth("brandTitle")}
            <br />
            {auth("brandSubtitle")}
          </h2>
          <ul className="flex flex-col gap-4 text-body">
            <li className="flex items-center gap-3">
              <span className="rounded-xs bg-accent p-2 text-foreground">
                <CheckIcon aria-hidden className="size-5" />
              </span>
              {auth("benefitRegistration")}
            </li>
            <li className="flex items-center gap-3">
              <span className="rounded-xs bg-brand-sky p-2 text-foreground">
                <QrCodeIcon aria-hidden className="size-5" />
              </span>
              {auth("benefitCard")}
            </li>
            <li className="flex items-center gap-3">
              <span className="rounded-xs bg-brand-peach p-2 text-foreground">
                <ShieldCheckIcon aria-hidden className="size-5" />
              </span>
              {auth("benefitPrivacy")}
            </li>
          </ul>
        </div>
        <LanguageSwitcher className="self-start text-foreground" />
      </aside>
      <div className="flex flex-1 flex-col lg:justify-center">
        <header className="flex items-center justify-between p-4 lg:hidden">
          <Link href="/" aria-label={t("back")} className={buttonVariants({ variant: "icon" })}>
            <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
          </Link>
          <LanguageSwitcher />
        </header>
        <MainContent className="max-w-lg flex-none pb-8 lg:px-9 lg:py-12">{children}</MainContent>
      </div>
    </div>
  );
}
