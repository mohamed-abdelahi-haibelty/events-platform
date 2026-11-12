import { getTranslations } from "next-intl/server";

/** Id of the `<main>` element of every page; the skip link moves focus there. */
export const MAIN_CONTENT_ID = "main";

/** First focusable element of every page: hidden until focused by keyboard. */
export async function SkipLink() {
  const t = await getTranslations("navigation");

  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-full focus:bg-primary focus:px-5 focus:text-sm focus:font-bold focus:text-primary-foreground focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-none"
    >
      {t("skipToContent")}
    </a>
  );
}
