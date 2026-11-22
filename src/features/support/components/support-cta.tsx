import { LifeBuoyIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { buttonVariants } from "@/components/ui/button-variants";
import { AGENCY_NAME } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";

/** "Need a hand? The agency can help with…" and the way to the request form. */
export async function SupportCallToAction() {
  const t = await getTranslations("support.cta");
  return (
    <section
      aria-labelledby="support-cta"
      className="flex flex-col items-start gap-3 rounded-lg bg-brand-sky p-4 sm:flex-row sm:items-center"
    >
      <LifeBuoyIcon aria-hidden className="size-6 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 id="support-cta" className="font-display text-h3 font-extrabold">
          {t("title")}
        </h2>
        <p className="text-small">{t("body", { agency: AGENCY_NAME })}</p>
      </div>
      <Link href="/organizer/support/new" className={buttonVariants({ size: "md" })}>
        {t("action")}
      </Link>
    </section>
  );
}
