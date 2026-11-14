import { SignInSkeleton } from "@/components/shell/skeletons";
import { Suspense } from "react";
import { z } from "zod";
import { publicEnv, serverEnv } from "@/lib/env";
import { TURNSTILE_TEST_SITE_KEY } from "@/lib/auth/turnstile";
import { getTranslations } from "next-intl/server";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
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
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-h1 font-extrabold lg:text-stat">{t("title")}</h1>
        <p className="text-small text-muted-foreground lg:hidden">{t("intro")}</p>
        <p className="hidden text-body text-muted-foreground lg:block">{t("desktopIntro")}</p>
      </div>
      <FormMessagesProvider>
        <SignInForm
          siteKey={siteKey}
          next={next}
          labels={{
            email: t("email"),
            send: t("send"),
            sending: t("sending"),
            codeTitle: t("codeTitle"),
            code: t("code"),
            sent: t("sent"),
            verify: t("verify"),
            verifying: t("verifying"),
            resend: t("resend"),
            cooldown: t("cooldown", { seconds: "{seconds}" }),
            changeEmail: t("changeEmail"),
          }}
        />
      </FormMessagesProvider>
      <p className="px-4 text-center text-xs text-muted-foreground">
        {t("legalPrefix")}{" "}
        <Link href="/terms" className="font-bold underline">
          {t("terms")}
        </Link>{" "}
        {t("legalJoin")}{" "}
        <Link href="/privacy" className="font-bold underline">
          {t("privacy")}
        </Link>
      </p>
    </div>
  );
}
