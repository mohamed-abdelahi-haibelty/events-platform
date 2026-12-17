import { getTranslations } from "next-intl/server";

import { type LanguageOption, LanguageLinks } from "./language-links";

/** The FR · ع · EN switcher from the design: keeps the current page, remembers the choice. */
export async function LanguageSwitcher({
  className,
  tone,
}: {
  className?: string;
  tone?: "card" | "ink";
}) {
  const t = await getTranslations("languageSwitcher");
  const languages = [
    { locale: "fr", short: t("fr.short"), name: t("fr.name") },
    { locale: "ar", short: t("ar.short"), name: t("ar.name") },
    { locale: "en", short: t("en.short"), name: t("en.name") },
  ] as const satisfies readonly LanguageOption[];

  return (
    <LanguageLinks
      label={t("label")}
      languages={languages}
      {...(className === undefined ? {} : { className })}
      {...(tone === undefined ? {} : { tone })}
    />
  );
}
