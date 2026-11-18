import { getTranslations } from "next-intl/server";

import { Logo } from "@/components/logo";
import { Skeleton } from "@/components/ui/skeleton";
import { APP_NAME } from "@/lib/config";

/**
 * Stands for the card page (`42b-chargement-carte`): a card-shaped skeleton in lime and
 * white tones (same A6 proportions and perforation), then the "preparing your card"
 * note. The region around it announces the loading once.
 */
export async function CardSkeleton() {
  const t = await getTranslations("cardPage.loading");
  return (
    <div aria-hidden className="grid gap-gutter pt-3 lg:max-w-138">
      <Skeleton className="size-11 rounded-sm lg:hidden" />
      <div className="aspect-105/148 overflow-hidden rounded-xl bg-card shadow-popover">
        <div className="flex aspect-105/96 flex-col gap-[4%] bg-brand-lime/40 p-[5.7%]">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-3">
              <span className="w-8 opacity-60">
                <Logo size={32} label={APP_NAME} />
              </span>
              <Skeleton tone="lime" className="h-2.5 w-24 rounded-full" />
            </span>
            <Skeleton tone="lime" className="h-7 w-24 rounded-full" />
          </div>
          <Skeleton tone="lime" className="flex-[3.7] rounded-lg" />
          <Skeleton tone="lime" className="h-6 w-2/3 rounded-full" />
          <div className="grid flex-[1.2] grid-cols-[30fr_22fr_38fr] gap-2">
            <Skeleton tone="lime" className="rounded-md" />
            <Skeleton tone="lime" className="rounded-md" />
            <Skeleton tone="lime" className="rounded-md" />
          </div>
        </div>
        <div className="flex gap-[4%] p-[4.8%]">
          <Skeleton className="aspect-square w-[44%] rounded-lg" />
          <div className="flex flex-1 flex-col gap-2.5 pt-2">
            <Skeleton className="h-2.5 w-1/2 rounded-full" />
            <Skeleton className="h-5 w-full rounded-full" />
            <Skeleton className="h-5 w-2/3 rounded-full" />
            <Skeleton className="h-5 w-3/4 rounded-full" />
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3 rounded-lg bg-primary p-4 text-primary-foreground">
        <span className="w-9 shrink-0">
          <Logo size={36} label={APP_NAME} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-body font-bold">{t("title")}</span>
          <span className="block text-small text-on-primary-muted">{t("text")}</span>
        </span>
        <span className="flex gap-1.5">
          {[0, 1, 2].map((dot) => (
            <span
              key={dot}
              className="size-2.5 rounded-full bg-brand-lime motion-safe:animate-dot"
              style={{ animationDelay: `${dot * 160}ms` }}
            />
          ))}
        </span>
      </div>
      <Skeleton className="h-13.5 rounded-full" />
    </div>
  );
}
