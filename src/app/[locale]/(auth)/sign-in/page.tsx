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
    <Suspense>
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
      <div className="rounded-md bg-accent p-5">
        <h1 className="font-display text-h1 font-extrabold">{t("title")}</h1>
        <p className="mt-2 text-small">{t("intro")}</p>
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
      <div className="flex flex-wrap justify-center gap-3 text-small text-muted-foreground">
        <Link href="/terms" className="underline">
          {t("terms")}
        </Link>
        <Link href="/privacy" className="underline">
          {t("privacy")}
        </Link>
      </div>
    </div>
  );
}
