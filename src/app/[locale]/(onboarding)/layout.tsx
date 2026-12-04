import { ArrowLeftIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { LanguageSwitcher } from "@/components/language-switcher";
import { MainContent } from "@/components/shell/main-content";
import { PrivateDocument } from "@/components/shell/private-document";
import { SiteHeader } from "@/components/shell/site-header";
import { buttonVariants } from "@/components/ui/button-variants";
import { Link } from "@/lib/i18n/navigation";

export { generatePrivateViewport as generateViewport } from "@/lib/private-viewport";
export const instant = false;

/**
 * Creating the profile after the first sign-in. Phones: a way home, the language
 * switcher and one column, as on sign-in. Desktop: the site's top bar and a centred
 * column wide enough for the fields two by two. Private and per request.
 */
export default async function OnboardingLayout({ children }: LayoutProps<"/[locale]">) {
  const t = await getTranslations("actions");
  return (
    <>
      <div className="hidden lg:block">
        <SiteHeader />
      </div>
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col lg:min-h-0 lg:max-w-190">
        <div className="flex flex-1 flex-col">
          <header className="flex items-center justify-between p-4 lg:hidden">
            <Link href="/" aria-label={t("back")} className={buttonVariants({ variant: "icon" })}>
              <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
            </Link>
            <LanguageSwitcher />
          </header>
          <MainContent className="max-w-lg flex-none pb-8 lg:max-w-none lg:px-0 lg:pt-1">
            <PrivateDocument />
            {children}
          </MainContent>
        </div>
      </div>
    </>
  );
}
