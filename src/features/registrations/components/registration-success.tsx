import type * as React from "react";
import { CalendarPlusIcon, QrCodeIcon, Share2Icon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Logo } from "@/components/logo";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

import { RegisteredCardLink } from "./registered-card-link";

/**
 * "You're in": the celebration (SuccessTile), then the card, adding to a calendar and
 * inviting friends. Rendered on the server, shown by the form once registered.
 */
export async function RegistrationSuccess({
  eventTitle,
  cardToken,
  icsHref,
  whatsappHref,
  after,
}: {
  eventTitle: string;
  /** Null only before the registration exists (the action re-renders the page). */
  cardToken: string | null;
  icsHref: string;
  whatsappHref: string;
  /** Shown once registered, after the card (the notification offer). */
  after?: React.ReactNode;
}) {
  const t = await getTranslations("registration.success");
  // On the white tile, the white secondary pill needs the muted fill to read as a button.
  const secondary = cn(buttonVariants({ variant: "secondary", width: "full" }), "bg-muted");
  return (
    <>
      <div className="flex items-center gap-4 rounded-lg bg-brand-lime px-4.5 py-4">
        <Logo variant="celebrate" size={60} motion="pop" />
        <div className="min-w-0">
          <h2 className="font-display text-h1 font-extrabold">{t("title")}</h2>
          <p className="mt-1 text-small font-medium">{t("text", { event: eventTitle })}</p>
        </div>
      </div>
      <div className="flex flex-col gap-2.5 rounded-lg bg-card p-tile">
        <RegisteredCardLink cardToken={cardToken} className={buttonVariants({ width: "full" })}>
          <QrCodeIcon aria-hidden />
          {t("card")}
        </RegisteredCardLink>
        <a href={icsHref} download className={secondary}>
          <CalendarPlusIcon aria-hidden />
          {t("calendar")}
        </a>
        <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className={secondary}>
          <Share2Icon aria-hidden />
          {t("share")}
        </a>
      </div>
      {after}
    </>
  );
}
