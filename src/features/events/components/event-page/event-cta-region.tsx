import {
  CalendarCheckIcon,
  ClockIcon,
  ExternalLinkIcon,
  MailIcon,
  PhoneIcon,
  XIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button-variants";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import type { EventCta } from "../../lib/event-cta";
import { CTA_NOTE, RegisterCta, RegisterLink } from "./register-cta";

type Props = {
  cta: EventCta;
  /** The live event (not a preview): enables "View my card" and the places left. */
  eventId?: string;
  capacity?: number | null;
  slug: string;
  organizer: { name: string; slug: string } | null;
  /** Formats an instant in the event's time zone as "19 nov. à 23:59". */
  formatInstant: (date: Date) => string;
};

/**
 * A state that cannot be acted on: looks like a button, is plain text. On desktop a
 * refusal (`blocked`: full, closed) is outlined and a finished event reads in ink.
 */
function Status({
  tone,
  icon,
  children,
}: {
  tone: "muted" | "blocked" | "done" | "danger";
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <p
      className={cn(
        "flex h-13.5 items-center justify-center gap-2 rounded-full px-6 font-display text-[17px] font-extrabold [&_svg]:size-4.5",
        tone === "danger"
          ? "bg-destructive text-destructive-foreground"
          : "bg-muted text-muted-foreground",
        tone === "blocked" && "lg:border-2 lg:border-border",
        tone === "done" && "lg:text-foreground",
      )}
    >
      {icon}
      {children}
    </p>
  );
}

/**
 * The event page's call to action, from `getEventCta`: a sticky bar at the bottom of
 * the screen on phones, a block in the side column on desktop. One note under it.
 */
export async function EventCtaRegion({
  cta,
  eventId,
  capacity,
  slug,
  organizer,
  formatInstant,
  inline = false,
}: Props & {
  /** In a preview the bar stays in the page's flow: it must not cover the editor. */
  inline?: boolean;
}) {
  const t = await getTranslations("eventPage.cta");
  const tPast = await getTranslations("eventPage.past");
  const primary = buttonVariants({ width: "full" });
  let action: ReactNode;
  let note: ReactNode = null;
  switch (cta.kind) {
    case "register": {
      const registerNote = t("registerNote", { date: formatInstant(cta.closesAt) });
      // A preview shows the plain button; the live page asks who is looking.
      action =
        inline || !eventId ? (
          <RegisterLink slug={slug} note={registerNote} />
        ) : (
          <Suspense fallback={<RegisterLink slug={slug} note={registerNote} />}>
            <RegisterCta
              eventId={eventId}
              slug={slug}
              capacity={capacity ?? null}
              note={registerNote}
              formatInstant={formatInstant}
            />
          </Suspense>
        );
      break;
    }
    case "not_open":
      action = (
        <Status tone="muted" icon={<ClockIcon aria-hidden />}>
          {t("notOpen")}
        </Status>
      );
      note = t("notOpenNote", { date: formatInstant(cta.opensAt) });
      break;
    case "closed":
      action = (
        <Status tone="blocked" icon={<ClockIcon aria-hidden />}>
          {t("closed")}
        </Status>
      );
      note = t("closedNote", { date: formatInstant(cta.closedAt) });
      break;
    case "full":
      action = (
        <Status tone="blocked" icon={<XIcon aria-hidden />}>
          {t("full")}
        </Status>
      );
      note = t("fullNote");
      break;
    case "external":
      action = (
        <a href={cta.url} target="_blank" rel="noopener noreferrer" className={primary}>
          <ExternalLinkIcon aria-hidden className="rtl:-scale-x-100" />
          {t("external")}
        </a>
      );
      note = t("externalNote");
      break;
    case "contact":
      action = (
        <a href={cta.email ? `mailto:${cta.email}` : `tel:${cta.phone ?? ""}`} className={primary}>
          {cta.email ? <MailIcon aria-hidden /> : <PhoneIcon aria-hidden />}
          {t("contact")}
        </a>
      );
      note = t("contactNote");
      break;
    case "past":
      action = (
        <Status tone="done" icon={<CalendarCheckIcon aria-hidden />}>
          {t("past")}
        </Status>
      );
      note = organizer ? (
        <Link
          href={{ pathname: "/organizers/[slug]", params: { slug: organizer.slug } }}
          className="underline underline-offset-4"
        >
          {tPast("organizerLink", { organizer: organizer.name })}
        </Link>
      ) : (
        <Link href="/events" className="underline underline-offset-4">
          {tPast("calendarLink")}
        </Link>
      );
      break;
    case "cancelled":
      action = (
        <Status tone="danger" icon={<XIcon aria-hidden />}>
          {t("cancelled")}
        </Status>
      );
      note = t("cancelledNote");
      break;
    case "none":
      return null;
    default: {
      const unreachable: never = cta;
      return unreachable;
    }
  }
  return (
    <div
      data-cta={cta.kind}
      className={
        inline
          ? "flex flex-col gap-2"
          : "fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2 bg-background px-4 pt-3.5 pb-[calc(18px+env(safe-area-inset-bottom))] shadow-sticky lg:static lg:z-auto lg:bg-transparent lg:p-0 lg:shadow-none"
      }
    >
      {action}
      {note ? <p className={CTA_NOTE}>{note}</p> : null}
    </div>
  );
}
