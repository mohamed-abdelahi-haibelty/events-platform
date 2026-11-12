import { getTranslations } from "next-intl/server";

export default async function HomePage() {
  const t = await getTranslations("common");

  return (
    <div className="flex flex-1 flex-col items-center justify-center py-12">
      <h1 className="font-display text-display">{t("appName")}</h1>
    </div>
  );
}
