import { SignInSkeleton } from "@/components/shell/skeletons";
import { Suspense } from "react";
import { z } from "zod";
import { publicEnv, serverEnv } from "@/lib/env";
import { TURNSTILE_TEST_SITE_KEY } from "@/lib/auth/turnstile";
import { getTranslations } from "next-intl/server";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { AuthBenefits } from "@/features/auth/components/auth-benefits";
import { SignInForm } from "@/features/auth/components/sign-in-form";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("title"), robots: { index: false, follow: false } };
}
export default function SignInPage(props: PageProps<"/[locale]/sign-in">) {
  return (
    <Suspense fallback={<SignInSkeleton />}>
      <SignInScreen {...props} />
    </Suspense>
  );
}
async function SignInScreen({ searchParams }: PageProps<"/[locale]/sign-in">) {
  const query = z.object({ next: z.string().max(2048).optional() }).safeParse(await searchParams);
  const next = query.success ? (query.data.next ?? "") : "";
  const siteKey =
    publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY ??
    (serverEnv.APP_ENV === "production" ? "" : TURNSTILE_TEST_SITE_KEY);
  const t = await getTranslations("auth");
  const legalLink = "font-semibold text-foreground underline underline-offset-2";
  return (
    <div className="flex flex-1 flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-display lg:text-stat">{t("title")}</h1>
        <p className="text-body text-pretty text-muted-foreground">{t("intro")}</p>
      </div>
      <FormMessagesProvider include="auth">
        <SignInForm siteKey={siteKey} next={next} />
      </FormMessagesProvider>
      <AuthBenefits size="small" className="px-1 lg:hidden" />
      <p className="mt-auto px-4 pt-2 text-center text-xs text-pretty text-muted-foreground">
        {t.rich("legal", {
          terms: (chunks) => (
            <Link href="/terms" className={legalLink}>
              {chunks}
            </Link>
          ),
          privacy: (chunks) => (
            <Link href="/privacy" className={legalLink}>
              {chunks}
            </Link>
          ),
        })}
      </p>
    </div>
  );
}
