import { AreaGuard } from "@/components/shell/area-guard";
import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { Logo } from "@/components/logo";
import { buttonVariants } from "@/components/ui/button";
import { getPathname } from "@/lib/i18n/navigation";
import { safeRedirect } from "@/lib/auth/safe-redirect";
import { z } from "zod";

export default function WelcomePage(props: PageProps<"/[locale]/welcome">) {
  return (
    <Suspense>
      <AreaGuard>
        <WelcomeScreen {...props} />
      </AreaGuard>
    </Suspense>
  );
}
async function WelcomeScreen({ searchParams }: PageProps<"/[locale]/welcome">) {
  const locale = await getLocale();
  const query = z.object({ next: z.string().max(2048).optional() }).safeParse(await searchParams);
  const destination = safeRedirect(
    query.success ? query.data.next : undefined,
    getPathname({ locale, href: "/profile" }),
  );
  const t = await getTranslations("auth");
  return (
    <div className="flex flex-col items-center gap-4 rounded-md bg-card p-6 text-center">
      <Logo variant="celebrate" size={64} />
      <h1 className="font-display text-h1 font-extrabold">{t("created")}</h1>
      <p>{t("createdHint")}</p>
      <a href={destination} className={buttonVariants()}>
        {t("continue")}
      </a>
    </div>
  );
}
