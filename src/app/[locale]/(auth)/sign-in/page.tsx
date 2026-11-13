import { getTranslations } from "next-intl/server";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { SignInForm } from "@/features/auth/components/sign-in-form";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("title"), robots: { index: false, follow: false } };
}
export default async function SignInPage() {
  const t = await getTranslations("auth");
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-md bg-accent p-5">
        <h1 className="font-display text-h1 font-extrabold">{t("title")}</h1>
        <p className="mt-2 text-small">{t("intro")}</p>
      </div>
      <FormMessagesProvider>
        <SignInForm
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
