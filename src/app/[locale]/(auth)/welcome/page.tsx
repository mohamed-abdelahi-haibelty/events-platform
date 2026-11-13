import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/logo";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/lib/i18n/navigation";

export default async function WelcomePage() {
  const t = await getTranslations("auth");
  return (
    <div className="flex flex-col items-center gap-4 rounded-md bg-card p-6 text-center">
      <Logo variant="celebrate" size={64} />
      <h1 className="font-display text-h1 font-extrabold">{t("created")}</h1>
      <p>{t("createdHint")}</p>
      <Link href="/profile" className={buttonVariants()}>
        {t("continue")}
      </Link>
    </div>
  );
}
