import { ArrowLeftIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "@/components/language-switcher";
import { MainContent } from "@/components/shell/main-content";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/lib/i18n/navigation";

export default async function AuthLayout({ children }: LayoutProps<"/[locale]">) {
  const t = await getTranslations("actions");
  return (
    <div className="mx-auto w-full max-w-lg">
      <header className="flex items-center justify-between p-4">
        <Link href="/" aria-label={t("back")} className={buttonVariants({ variant: "icon" })}>
          <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
        </Link>
        <LanguageSwitcher />
      </header>
      <MainContent className="pb-8">{children}</MainContent>
    </div>
  );
}
