import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { BellOffIcon, CircleAlertIcon } from "lucide-react";

import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button-variants";
import { isOptOutStatus, OPT_OUT_STATUSES } from "@/features/registrations/lib/opt-out-status";
import { Link } from "@/lib/i18n/navigation";

export function generateStaticParams() {
  return OPT_OUT_STATUSES.map((status) => ({ status }));
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("remindersOff");
  return { title: t("pageTitle"), robots: { index: false, follow: false } };
}

/**
 * Where the reminder email's "turn off reminders" link lands (after the API route did
 * the work): one static page per outcome, no login needed. The account switch is the
 * way back.
 */
export default async function RemindersOffPage({
  params,
}: PageProps<"/[locale]/reminders/off/[status]">) {
  const { status } = await params;
  if (!isOptOutStatus(status)) notFound();
  const t = await getTranslations("remindersOff");
  const Icon = status === "done" ? BellOffIcon : CircleAlertIcon;
  const copy = {
    done: { title: t("done.title"), body: t("done.body") },
    used: { title: t("used.title"), body: t("used.body") },
    invalid: { title: t("invalid.title"), body: t("invalid.body") },
    limited: { title: t("limited.title"), body: t("limited.body") },
  }[status];
  return (
    <div className="flex flex-col gap-2.5 lg:mx-auto lg:w-full lg:max-w-2xl lg:gap-4">
      <Card tone={status === "done" ? "primary" : "default"} className="gap-3 p-5 lg:p-8">
        <Icon aria-hidden className="size-7" />
        <h1 className="font-display text-h1">{copy.title}</h1>
        <p className="text-body">{copy.body}</p>
        <div className="mt-2 flex flex-col gap-2.5 sm:flex-row">
          <Link href="/profile/preferences" className={buttonVariants({ size: "md" })}>
            {t("account")}
          </Link>
          <Link href="/events" className={buttonVariants({ variant: "secondary", size: "md" })}>
            {t("events")}
          </Link>
        </div>
      </Card>
    </div>
  );
}
