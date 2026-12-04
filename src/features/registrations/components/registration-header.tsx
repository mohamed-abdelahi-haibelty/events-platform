import { CalendarIcon, ChevronRightIcon, MapPinIcon, XIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { Logo } from "@/components/logo";
import { CloudImage } from "@/components/media/cloud-image";
import { buttonVariants } from "@/components/ui/button-variants";
import { Link } from "@/lib/i18n/navigation";

const CRUMB =
  "rounded-xs underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring";

/**
 * The registration screen's frame: a way back to the event, the screen title, the event
 * it is for (cover, title, date and place) and the screen itself (`children`).
 * Phones: one column, a close button beside the title and a compact event tile.
 * Desktop: a trail back to the event, the event with a large cover (and `note`) on the
 * start side, the title (`heading`, `intro`) and the screen on the end side.
 */
export async function RegistrationHeader({
  slug,
  title,
  titleLocale,
  when,
  date,
  place,
  coverPublicId,
  placesLeft,
  heading,
  intro,
  note,
  children,
}: {
  slug: string;
  title: string;
  titleLocale: string;
  /** "20 nov. 2026 · Nouakchott" */
  when: string;
  /** Desktop date chip: "20 nov. · 21:00". */
  date: string;
  /** Desktop place chip: "Mukhraj 8, Riyad", none for an online event. */
  place: string | null;
  coverPublicId: string | null;
  /** "12 places left", when few remain. */
  placesLeft: string | null;
  /** The desktop title, "Inscription" when absent. */
  heading?: string;
  intro?: string;
  /** The desktop note under the event. */
  note?: string;
  children: ReactNode;
}) {
  const t = await getTranslations("registration");
  const seo = await getTranslations("seo");
  const navigation = await getTranslations("navigation");
  const eventHref = { pathname: "/events/[slug]", params: { slug } } as const;
  return (
    <div className="flex flex-col gap-gutter md:gap-4 lg:grid lg:grid-cols-[31.25rem_minmax(0,1fr)] lg:grid-rows-[auto_auto_1fr] lg:items-start lg:gap-x-4 lg:gap-y-4">
      <nav aria-label={seo("breadcrumbs")} className="hidden lg:col-span-2 lg:block">
        <ol className="flex items-center gap-3 text-small font-semibold text-muted-foreground">
          <li>
            <Link href="/events" className={CRUMB}>
              {navigation("events")}
            </Link>
          </li>
          <ChevronRightIcon aria-hidden className="size-3.5 rtl:-scale-x-100" />
          <li>
            <Link href={eventHref} lang={titleLocale} dir="auto" className={CRUMB}>
              {title}
            </Link>
          </li>
          <ChevronRightIcon aria-hidden className="size-3.5 rtl:-scale-x-100" />
          <li aria-current="page" className="text-foreground">
            {t("title")}
          </li>
        </ol>
      </nav>

      <div className="flex items-center justify-between gap-3 pt-3 lg:col-start-2 lg:row-start-2 lg:block lg:pt-0">
        <Link
          href={eventHref}
          aria-label={t("close")}
          className={buttonVariants({ variant: "icon", className: "lg:hidden" })}
        >
          <XIcon aria-hidden />
        </Link>
        <div>
          <h1 className="font-display text-h3 font-extrabold lg:text-[34px] lg:leading-tight">
            {heading ? (
              <>
                <span className="lg:hidden">{t("title")}</span>
                <span className="hidden lg:inline">{heading}</span>
              </>
            ) : (
              t("title")
            )}
          </h1>
          {intro ? (
            <p className="hidden text-body font-medium text-muted-foreground lg:block">{intro}</p>
          ) : null}
        </div>
      </div>

      <div className="contents lg:col-start-1 lg:row-span-2 lg:row-start-2 lg:flex lg:flex-col lg:gap-3">
        <div className="flex items-center gap-3 rounded-lg bg-card p-2 lg:flex-col lg:items-stretch lg:gap-3 lg:rounded-xl lg:p-2.5 lg:pb-5">
          {coverPublicId ? (
            <CloudImage
              family="cover"
              publicId={coverPublicId}
              alt=""
              sizes="(min-width: 1024px) 480px, 96px"
              className="w-24 shrink-0 rounded-sm lg:aspect-auto lg:h-60 lg:w-full lg:rounded-[18px]"
            />
          ) : null}
          <p className="flex min-w-0 flex-col gap-0.5 px-1 lg:gap-1.5 lg:px-2.5">
            <span
              lang={titleLocale}
              dir="auto"
              className="font-display text-lg font-extrabold break-words lg:text-[28px] lg:leading-tight"
            >
              {title}
            </span>
            <span className="text-small text-muted-foreground lg:hidden">{when}</span>
            <span className="hidden flex-wrap gap-1.5 lg:flex">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-lime px-2.5 py-1 text-xs font-bold">
                <CalendarIcon aria-hidden className="size-3.5" />
                {date}
              </span>
              {place ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-peach px-2.5 py-1 text-xs font-bold">
                  <MapPinIcon aria-hidden className="size-3.5" />
                  {place}
                </span>
              ) : null}
            </span>
            {placesLeft ? (
              <span className="mt-1 w-fit rounded-full bg-brand-lime px-2.5 py-0.5 text-xs font-bold">
                {placesLeft}
              </span>
            ) : null}
          </p>
        </div>
        {note ? (
          <div className="hidden items-center gap-4 rounded-xl bg-primary p-5 text-primary-foreground lg:flex">
            <Logo decorative size={52} />
            <p className="text-sm font-medium">{note}</p>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-gutter md:gap-4 lg:col-start-2 lg:row-start-3">
        {children}
      </div>
    </div>
  );
}
