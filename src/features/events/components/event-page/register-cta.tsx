import { CheckIcon, QrCodeIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { buttonVariants } from "@/components/ui/button-variants";
import { getOwnRegistration } from "@/features/registrations/queries";
import { reportError } from "@/lib/errors/report";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { placesLeftHint } from "../../lib/places-left";
import { getRegisteredCount } from "../../queries";

type Props = {
  eventId: string;
  slug: string;
  capacity: number | null;
  /** "Registration until …", under the button. */
  note: string;
  formatInstant: (date: Date) => string;
};

export const CTA_NOTE = "text-center text-xs font-medium text-muted-foreground";

/** "Register", as in the cached page: the shape the live version replaces. */
export async function RegisterLink({
  slug,
  note,
  placesLeft = null,
}: Pick<Props, "slug" | "note"> & { placesLeft?: number | null }) {
  const t = await getTranslations("eventPage.cta");
  return (
    <>
      <Link
        href={{ pathname: "/events/[slug]/register", params: { slug } }}
        className={buttonVariants({ width: "full" })}
      >
        <CheckIcon aria-hidden />
        {placesLeft ? t("registerPlacesLeft", { count: placesLeft }) : t("register")}
      </Link>
      <p className={CTA_NOTE}>{note}</p>
    </>
  );
}

/**
 * The live part of "Register" (a dynamic hole, never in the cached shell): "View my
 * card" for a signed-in person already registered, else "Register" with the places
 * left when few remain. An anonymous visitor costs no database query (no session
 * cookie, cached count). If it fails, the plain button stays.
 */
export async function RegisterCta({ eventId, slug, capacity, note, formatInstant }: Props) {
  let own: Awaited<ReturnType<typeof getOwnRegistration>>;
  let count: number | null;
  try {
    [own, count] = await Promise.all([
      getOwnRegistration(eventId),
      capacity === null ? null : getRegisteredCount(eventId),
    ]);
  } catch (error) {
    reportError(error, { boundary: "segment" });
    return <RegisterLink slug={slug} note={note} />;
  }
  if (own) {
    const t = await getTranslations("eventPage.cta");
    return (
      <>
        {/* The card page comes with the card; until then, the registrations page. */}
        <Link
          href="/registrations"
          data-cta="registered"
          className={cn(buttonVariants({ width: "full" }), "bg-brand-lime text-foreground")}
        >
          <QrCodeIcon aria-hidden />
          {t("viewCard")}
        </Link>
        <p className={CTA_NOTE}>{t("registeredNote", { date: formatInstant(own.createdAt) })}</p>
      </>
    );
  }
  const placesLeft = count === null ? null : placesLeftHint(capacity, count);
  return <RegisterLink slug={slug} note={note} placesLeft={placesLeft} />;
}
