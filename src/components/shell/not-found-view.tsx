import { getTranslations } from "next-intl/server";
import { CalendarIcon, HomeIcon } from "lucide-react";

import { Logo } from "@/components/logo";
import { STATUS_TILE_ACTION_CLASSES } from "@/components/status-tile";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import { Link } from "@/lib/i18n/navigation";

/** Same not-found content, stacked on phones and split into two desktop tiles. */
export async function NotFoundView() {
  const t = await getTranslations("notFound");
  const nav = await getTranslations("navigation");
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <section className="flex flex-col items-center gap-3 rounded-lg bg-card px-5 py-7 text-center lg:col-span-7 lg:items-start lg:p-11 lg:text-start">
        <p
          aria-hidden="true"
          className="font-display text-6xl leading-none font-extrabold lg:text-8xl"
        >
          {t("code")}
        </p>
        <Logo size={92} motion="bob" className="lg:hidden" />
        <h1 className="font-display text-h1 lg:text-4xl">{t("title")}</h1>
        <p className="text-sm font-medium text-muted-foreground lg:text-base">{t("message")}</p>
        <div className="flex w-full gap-2 lg:w-auto">
          <Link href="/events" className={`${STATUS_TILE_ACTION_CLASSES} lg:w-auto`}>
            <CalendarIcon aria-hidden className="size-5" />
            {t("action")}
          </Link>
          <Link
            href="/"
            className={cn(
              buttonVariants({ variant: "secondary", size: "md" }),
              "hidden bg-muted lg:inline-flex",
            )}
          >
            <HomeIcon aria-hidden />
            {nav("home")}
          </Link>
        </div>
      </section>
      <aside
        aria-hidden="true"
        className="hidden items-center justify-center rounded-lg bg-brand-peach lg:col-span-5 lg:flex"
      >
        <Logo size={210} motion="bob" />
      </aside>
    </div>
  );
}
