import { ArrowLeftIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "@/components/language-switcher";
import { BrandLogo } from "@/components/brand-logo";
import { Logo } from "@/components/logo";
import { MainContent } from "@/components/shell/main-content";
import { buttonVariants } from "@/components/ui/button-variants";
import { AuthBenefits } from "@/features/auth/components/auth-benefits";
import { Link } from "@/lib/i18n/navigation";

/**
 * The brand panel and the form. On a phone the panel is a compact ink tile above the
 * form (mascot and promise); from `lg` it is the left half, with the benefits.
 */
export default async function AuthLayout({ children }: LayoutProps<"/[locale]">) {
  const t = await getTranslations("actions");
  const auth = await getTranslations("auth");
  const common = await getTranslations("common");
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col lg:max-w-none lg:flex-row lg:gap-8 lg:p-4">
      <header className="flex items-center justify-between p-4 lg:hidden">
        <Link href="/" aria-label={t("back")} className={buttonVariants({ variant: "icon" })}>
          <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
        </Link>
        <LanguageSwitcher />
      </header>
      <aside className="mx-4 flex items-center gap-4 rounded-[24px] bg-primary px-5 py-4 text-primary-foreground lg:mx-0 lg:min-h-full lg:w-1/2 lg:shrink-0 lg:flex-col lg:items-stretch lg:justify-between lg:gap-0 lg:rounded-[28px] lg:p-10">
        <Link
          href="/"
          className="hidden self-start rounded-sm focus-visible:ring-2 focus-visible:ring-primary-foreground lg:block"
        >
          <BrandLogo label={common("appName")} />
        </Link>
        <div className="flex min-w-0 flex-1 items-center gap-4 lg:flex-none lg:flex-col lg:items-start lg:gap-6">
          <span className="lg:hidden">
            <Logo size={60} motion="idle" />
          </span>
          <span className="hidden lg:block">
            <Logo size={132} motion="idle" />
          </span>
          <h2 className="min-w-0 font-display text-h2 text-balance lg:text-hero">
            {auth("brandTitle")}{" "}
            <span className="text-accent lg:block">{auth("brandSubtitle")}</span>
          </h2>
          <AuthBenefits className="hidden lg:flex" />
        </div>
        {/* The switcher's ink tone is CSS only: it ships on every page, under a JS budget. */}
        <LanguageSwitcher className="hidden self-start lg:block [&_a:not([aria-current])]:text-primary-foreground [&_a:not([aria-current])]:hover:bg-primary-foreground/15 [&_ul]:bg-primary-foreground/10" />
      </aside>
      <div className="flex flex-1 flex-col lg:justify-center">
        <MainContent className="max-w-lg pt-6 pb-6 lg:flex-none lg:px-9 lg:py-12">
          {children}
        </MainContent>
      </div>
    </div>
  );
}
