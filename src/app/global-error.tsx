"use client";

import { useParams } from "next/navigation";
import { useEffect } from "react";

import { reportError } from "@/lib/errors/report";

import "./globals.css";

/**
 * Last resort, when the root layout itself fails: it replaces the whole document, so
 * it carries its own tiny dictionary instead of the translation catalogues.
 */
const DICTIONARY = {
  fr: {
    dir: "ltr",
    title: "Quelque chose n'a pas fonctionné",
    message: "Une erreur inattendue s'est produite. Réessayez dans un instant.",
    retry: "Réessayer",
  },
  ar: {
    dir: "rtl",
    title: "حدث خلل ما",
    message: "حدث خطأ غير متوقع. أعد المحاولة بعد لحظات.",
    retry: "إعادة المحاولة",
  },
  en: {
    dir: "ltr",
    title: "Something went wrong",
    message: "Something unexpected happened. Try again in a moment.",
    retry: "Try again",
  },
} as const;

type DictionaryLocale = keyof typeof DICTIONARY;

function isDictionaryLocale(value: unknown): value is DictionaryLocale {
  return typeof value === "string" && Object.hasOwn(DICTIONARY, value);
}

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const { locale } = useParams<{ locale?: string }>();
  const lang = isDictionaryLocale(locale) ? locale : "fr";
  const text = DICTIONARY[lang];

  useEffect(() => {
    reportError(error, { boundary: "global" });
  }, [error]);

  return (
    <html lang={lang} dir={text.dir}>
      <body className="flex min-h-dvh items-center justify-center bg-background p-gutter font-sans text-foreground">
        <main className="flex w-full max-w-sm flex-col items-center gap-3 rounded-lg bg-card px-5 py-7 text-center">
          <title>{text.title}</title>
          <h1 className="text-h1 font-extrabold">{text.title}</h1>
          <p className="text-sm font-medium text-muted-foreground">{text.message}</p>
          <button
            type="button"
            onClick={retry}
            className="inline-flex h-12 w-full items-center justify-center rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            {text.retry}
          </button>
        </main>
      </body>
    </html>
  );
}
