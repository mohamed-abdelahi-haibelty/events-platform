import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { LanguageSwitcher } from "@/components/language-switcher";
import { Logo } from "@/components/logo";
import { Wordmark } from "@/components/wordmark";
import { Card } from "@/components/ui/card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("comingSoon");
  return { title: t("title"), description: t("lead"), robots: { index: false, follow: false } };
}

/**
 * Shown at every address while the pre-launch gate is closed (see `src/lib/launch-gate.ts`).
 * The proxy rewrites to it, so the address bar keeps what the visitor typed.
 */
export default async function ComingSoonPage() {
  const t = await getTranslations("comingSoon");
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
      <Card tone="primary" className="w-full max-w-xl items-center gap-4 p-8 text-center lg:p-12">
        <Logo size={72} motion="none" decorative />
        <Wordmark height={26} />
        <h1 className="font-display text-h1">{t("title")}</h1>
        <p className="text-body text-on-primary-muted">{t("lead")}</p>
      </Card>
      <LanguageSwitcher />
    </main>
  );
}
