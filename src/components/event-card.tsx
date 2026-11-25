import type { Locale } from "@/lib/config";
import { contentProps } from "@/lib/i18n/content-language";
import { type Href, Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";
import { ChevronRightIcon, MapPinIcon } from "lucide-react";
import type * as React from "react";

import { DateBadge } from "@/components/date-badge";
import { Badge } from "@/components/ui/badge";
import { cardVariants } from "@/components/ui/card";

type EventCardBase = {
  href: Href;
  title: string;
  /** The language the title is written in, when it can differ from the page's. */
  titleLocale?: Locale;
  /** The cover image element (next/image), cropped by the card. Decorative when the title says it all. */
  cover: React.ReactNode;
  className?: string;
};

type FeaturedEventCard = EventCardBase & {
  variant: "featured";
  summary: string;
  venue: string;
  day: string;
  month: string;
  /** "À la une" pill on the image. */
  featuredLabel?: string;
};

type TileEventCard = EventCardBase & {
  variant: "tile";
  /** Accent colour; repeating tiles alternate peach → sky → lime (see ACCENT_TONES). */
  tone: "peach" | "sky" | "lime";
  dateLabel: string;
  city: string;
  /** "Cherche sponsors" pill on the image. */
  sponsorLabel?: string;
};

type RowEventCard = EventCardBase & {
  variant: "row";
  /** "date · city", already formatted. */
  meta: string;
};

type ListingEventCard = EventCardBase & {
  variant: "listing";
  /** Surface; calendar grids rotate sky → lime → peach → default. */
  tone: "default" | "peach" | "sky" | "lime";
  day: string;
  month: string;
  /** Full date, already formatted in the event's time zone ("20 nov. 2026"). */
  dateLabel: string;
  summary?: string;
  city?: string;
  /** "Cherche sponsors" pill on the image. */
  sponsorLabel?: string;
  /** Short facts under the title: type, price, registration state. */
  tags: readonly string[];
};

type EventCardProps = FeaturedEventCard | TileEventCard | RowEventCard | ListingEventCard;

const linkClasses =
  "group/event transition-transform duration-180 ease-out-soft outline-none hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const coverClasses =
  "relative overflow-hidden rounded-sm bg-muted [&_img]:size-full [&_img]:animate-image-in [&_img]:object-cover [&_img]:transition-transform [&_img]:duration-550 [&_img]:ease-out-soft group-hover/event:[&_img]:scale-106";

function Venue({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1 text-xs font-semibold">
      <MapPinIcon aria-hidden className="size-3.25 shrink-0" />
      {children}
    </span>
  );
}

/** Event in a tile grid: `featured` (full width), `tile` (half width, accent), `row` (list). */
export function EventCard(props: EventCardProps) {
  switch (props.variant) {
    case "featured":
      return (
        <Link
          href={props.href}
          className={cn(cardVariants({ span: 2, padding: "image" }), linkClasses, props.className)}
        >
          <div className={cn(coverClasses, "h-37.5")}>
            {props.cover}
            {props.featuredLabel ? (
              <Badge variant="featured" className="absolute start-2.5 top-2.5">
                {props.featuredLabel}
              </Badge>
            ) : null}
          </div>
          <div className="flex items-start justify-between gap-3 px-2 pt-2.5 pb-1.5">
            <div className="flex min-w-0 flex-col gap-1">
              <h3 {...contentProps(props.titleLocale, "font-display text-h2")}>{props.title}</h3>
              <p className="text-xs text-muted-foreground">{props.summary}</p>
              <Venue>{props.venue}</Venue>
            </div>
            <DateBadge day={props.day} month={props.month} />
          </div>
        </Link>
      );
    case "tile":
      return (
        <Link
          href={props.href}
          className={cn(
            cardVariants({ tone: props.tone, span: 1, padding: "image" }),
            "gap-2",
            linkClasses,
            props.className,
          )}
        >
          <div className={cn(coverClasses, "h-24")}>
            {props.cover}
            {props.sponsorLabel ? (
              <Badge variant="sponsor" className="absolute start-2 top-2">
                {props.sponsorLabel}
              </Badge>
            ) : null}
          </div>
          <div className="flex flex-col gap-1 px-1 pb-1">
            <h3
              {...contentProps(
                props.titleLocale,
                "font-display text-sm leading-[1.15] font-extrabold",
              )}
            >
              {props.title}
            </h3>
            <p className="text-xs font-medium">{props.dateLabel}</p>
            <Venue>{props.city}</Venue>
          </div>
        </Link>
      );
    case "row":
      return (
        <Link
          href={props.href}
          className={cn(
            cardVariants({ span: 2, padding: "image" }),
            "flex-row items-center gap-3",
            linkClasses,
            props.className,
          )}
        >
          <div className={cn(coverClasses, "h-17 w-21 shrink-0")}>{props.cover}</div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h3
              {...contentProps(
                props.titleLocale,
                "font-display text-sm leading-[1.15] font-extrabold",
              )}
            >
              {props.title}
            </h3>
            <p className="text-xs font-medium text-muted-foreground">{props.meta}</p>
          </div>
          <ChevronRightIcon aria-hidden className="me-1 size-4.5 shrink-0 rtl:-scale-x-100" />
        </Link>
      );
    case "listing":
      return (
        <Link
          href={props.href}
          className={cn(
            cardVariants({ tone: props.tone, span: 1, padding: "image" }),
            "h-full gap-2",
            linkClasses,
            props.className,
          )}
        >
          <div className={cn(coverClasses, "aspect-video")}>
            {props.cover}
            {props.sponsorLabel ? (
              <Badge variant="sponsor" className="absolute start-2.5 top-2.5">
                {props.sponsorLabel}
              </Badge>
            ) : null}
          </div>
          <div className="flex flex-1 items-start justify-between gap-3 px-1.5 pb-1.5">
            <div className="flex min-w-0 flex-col gap-1">
              <h3 {...contentProps(props.titleLocale, "font-display text-h3")}>{props.title}</h3>
              {props.summary ? <p className="line-clamp-2 text-xs">{props.summary}</p> : null}
              <p className="text-xs font-medium">
                <time>{props.dateLabel}</time>
              </p>
              {props.city ? <Venue>{props.city}</Venue> : null}
              {props.tags.length ? (
                <ul className="mt-1 flex flex-wrap gap-1">
                  {props.tags.map((tag) => (
                    <li key={tag}>
                      <Badge variant={props.tone === "default" ? "muted" : "featured"}>{tag}</Badge>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <DateBadge
              aria-hidden
              day={props.day}
              month={props.month}
              {...(props.tone === "default" ? {} : { className: "bg-card" })}
            />
          </div>
        </Link>
      );
    default: {
      const exhaustive: never = props;
      return exhaustive;
    }
  }
}
