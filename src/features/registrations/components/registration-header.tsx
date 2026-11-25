import { XIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { CloudImage } from "@/components/media/cloud-image";
import { buttonVariants } from "@/components/ui/button-variants";
import { Link } from "@/lib/i18n/navigation";

/**
 * The registration screen's top: a way back to the event, the screen title, and the
 * event it is for (cover, title, date and place).
 */
export async function RegistrationHeader({
  slug,
  title,
  titleLocale,
  when,
  coverPublicId,
  placesLeft,
}: {
  slug: string;
  title: string;
  titleLocale: string;
  /** "20 nov. 2026 · Nouakchott" */
  when: string;
  coverPublicId: string | null;
  /** "12 places left", when few remain. */
  placesLeft: string | null;
}) {
  const t = await getTranslations("registration");
  return (
    <>
      <div className="flex items-center justify-between gap-3 pt-3">
        <Link
          href={{ pathname: "/events/[slug]", params: { slug } }}
          aria-label={t("close")}
          className={buttonVariants({ variant: "icon" })}
        >
          <XIcon aria-hidden />
        </Link>
        <h1 className="font-display text-h3 font-extrabold">{t("title")}</h1>
      </div>
      <div className="flex items-center gap-3 rounded-lg bg-card p-2">
        {coverPublicId ? (
          <CloudImage
            family="cover"
            publicId={coverPublicId}
            alt=""
            sizes="96px"
            className="w-24 shrink-0 rounded-sm"
          />
        ) : null}
        <p className="flex min-w-0 flex-col gap-0.5 px-1">
          <span
            lang={titleLocale}
            dir="auto"
            className="font-display text-lg font-extrabold break-words"
          >
            {title}
          </span>
          <span className="text-small text-muted-foreground">{when}</span>
          {placesLeft ? (
            <span className="mt-1 w-fit rounded-full bg-brand-lime px-2.5 py-0.5 text-xs font-bold">
              {placesLeft}
            </span>
          ) : null}
        </p>
      </div>
    </>
  );
}
