import { Suspense } from "react";
import { AreaGuard } from "@/components/shell/area-guard";
import { LoadingRegion, TextTileSkeleton } from "@/components/shell/skeletons";
import { ArrowLeftIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

import { MainContent } from "@/components/shell/main-content";
import { buttonVariants } from "@/components/ui/button-variants";
import { getPathname } from "@/lib/i18n/navigation";

/** Scanner app shell: full screen, a back button to the account, no bars. */
export default async function ScanLayout({ children }: LayoutProps<"/[locale]/scan">) {
  const [t, locale] = await Promise.all([getTranslations("actions"), getLocale()]);

  return (
    <>
      <header className="mx-auto flex w-full max-w-content items-center px-4 pt-3.5 pb-2.5">
        <a
          href={getPathname({ locale, href: "/profile" })}
          aria-label={t("back")}
          className={buttonVariants({ variant: "icon" })}
        >
          <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
        </a>
      </header>
      <MainContent className="pb-8">
        <Suspense
          fallback={
            <LoadingRegion>
              <TextTileSkeleton />
            </LoadingRegion>
          }
        >
          <AreaGuard>{children}</AreaGuard>
        </Suspense>
      </MainContent>
    </>
  );
}
