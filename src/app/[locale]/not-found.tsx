import { getTranslations } from "next-intl/server";

import { BrandLogo } from "@/components/brand-logo";
import { DeveloperCredit } from "@/components/shell/developer-credit";
import { MainContent } from "@/components/shell/main-content";
import { NotFoundView } from "@/components/shell/not-found-view";
import { Link } from "@/lib/i18n/navigation";

/**
 * The translated 404, for unknown addresses and `notFound()` anywhere under a locale:
 * the logo row (a way home) and the not-found tile (a way to the calendar).
 */
export default async function LocaleNotFound() {
  const tCommon = await getTranslations("common");

  return (
    <>
      <header className="mx-auto flex w-full max-w-content items-center px-4 pt-3.5 pb-2.5 lg:px-8 lg:py-4">
        <Link
          href="/"
          className="rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
        >
          <BrandLogo label={tCommon("appName")} />
        </Link>
      </header>
      <MainContent>
        <NotFoundView />
      </MainContent>
      <div className="pb-25 lg:pb-8">
        <DeveloperCredit />
      </div>
    </>
  );
}
