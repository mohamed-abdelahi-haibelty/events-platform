import type { Locale } from "@/lib/config";
import { contentProps } from "@/lib/i18n/content-language";
import { type Href, Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";
import { ChevronRightIcon, MapPinIcon, SparklesIcon } from "lucide-react";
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
  /** White, or lime for an event under way: the colour says something. */
  tone: "default" | "lime";
  day: string;
  month: string;
  /** Full date, already formatted in the event's time zone, for assistive technology. */
  dateLabel: string;
  /** What the date tile does not say ("vendredi · 17:00"); see `whenLabels`. */
  whenLabel: string;
  /** The same without a date tile beside it ("ven. 25 déc. · 17:00"), on compact cards. */
  whenAloneLabel: string;
  summary?: string;
  city?: string;
  /** "Cherche sponsors" pill on the image. */
  sponsorLabel?: string;
  /** Registration state worth knowing before opening the event ("Complet"). */
  stateLabel?: string;
  /** Short facts under the title: type, price. */
  tags: readonly string[];
  /** Why the event is suggested ("Parce que vous suivez Musique"). */
  reason?: string;
  /** On phones, a short row (small cover, no summary) instead of a full card. */
  phoneCompact?: boolean;
  /**
   * The desktop presentation (from `lg`, phones unchanged). On the home grid `featured` is
   * the large first card, `side` the two stacked beside it (150 px image) and `bottom`
   * the row under it (170 px image); calendar and landing grids use `bottom`.
   */
  desktopLayout?: "featured" | "side" | "bottom";
  /** Pill on a featured card's image, from `lg` ("Prochain événement"). */
  featuredLabel?: string;
  /** "Venue · city", the featured card's location line from `lg`. */
  venueLine?: string;
  /** Overrides the cover's 16:9 box, e.g. a flatter cover for a card alone in a wide row. */
  coverClassName?: string;
};

type EventCardProps = FeaturedEventCard | TileEventCard | RowEventCard | ListingEventCard;

const linkClasses =
  "group/event transition-transform duration-180 ease-out-soft outline-none hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const coverClasses =
  "relative overflow-hidden rounded-sm bg-muted [&_img]:size-full [&_img]:animate-image-in [&_img]:object-cover [&_img]:transition-transform [&_img]:duration-550 [&_img]:ease-out-soft group-hover/event:[&_img]:scale-106";

function Venue({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("flex items-center gap-1 text-xs font-semibold", className)}>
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
    case "listing": {
      const featured = props.desktopLayout === "featured";
      const compact = props.desktopLayout === "side" || props.desktopLayout === "bottom";
      const tagVariant = props.tone === "default" ? "muted" : "featured";
      return (
        <Link
          href={props.href}
          className={cn(
            cardVariants({ tone: props.tone, span: 1, padding: "image" }),
            "h-full gap-2",
            props.phoneCompact && "max-sm:flex-row max-sm:gap-2.5",
            featured && "lg:gap-3.5 lg:rounded-xl lg:p-2.5",
            compact && "lg:gap-3 lg:p-2.5",
            linkClasses,
            props.className,
          )}
        >
          <div
            className={cn(
              coverClasses,
              "aspect-video",
              props.phoneCompact && "max-sm:aspect-auto max-sm:w-26 max-sm:shrink-0",
              featured && "lg:aspect-auto lg:min-h-95 lg:flex-1 lg:rounded-lg",
              props.desktopLayout === "side" && "lg:aspect-auto lg:h-37.5",
              props.desktopLayout === "bottom" && "lg:aspect-auto lg:h-42.5",
              props.coverClassName,
            )}
          >
            {props.cover}
            {props.sponsorLabel ? (
              <Badge
                variant="sponsor"
                className={cn("absolute start-2.5 top-2.5", props.phoneCompact && "max-sm:hidden")}
              >
                {props.sponsorLabel}
              </Badge>
            ) : null}
            {featured && props.featuredLabel ? (
              <Badge
                variant="featured"
                className="absolute start-3.5 top-3.5 hidden px-3 py-1.25 text-xs lg:inline-flex"
              >
                {props.featuredLabel}
              </Badge>
            ) : null}
          </div>
          <div
            className={cn(
              "flex min-w-0 flex-1 items-start justify-between gap-3 px-1.5 pb-1.5",
              featured && "lg:flex-none lg:items-end lg:px-3 lg:pb-2.5",
              compact && "lg:items-end lg:gap-2.5",
            )}
          >
            <div className={cn("flex min-w-0 flex-col gap-1", compact && "lg:gap-0.75")}>
              <h3
                {...contentProps(
                  props.titleLocale,
                  cn(
                    "font-display text-h3",
                    featured && "lg:text-display lg:leading-tight",
                    compact && "lg:text-lead",
                  ),
                )}
              >
                {props.title}
              </h3>
              {props.summary ? (
                <p
                  {...contentProps(
                    props.titleLocale,
                    cn(
                      "line-clamp-2 text-xs",
                      props.phoneCompact && "max-sm:hidden",
                      featured && "lg:line-clamp-1 lg:text-body lg:font-medium",
                      compact && "lg:line-clamp-1 lg:text-small lg:leading-tight lg:font-medium",
                      (featured || compact) &&
                        props.tone === "default" &&
                        "lg:text-muted-foreground",
                    ),
                  )}
                >
                  {props.summary}
                </p>
              ) : null}
              <p className="text-xs font-semibold lg:text-small lg:leading-tight">
                <time className="sr-only">{props.dateLabel}</time>
                <span
                  aria-hidden
                  className={cn(
                    "inline-block first-letter:uppercase",
                    props.phoneCompact && "max-sm:hidden",
                  )}
                >
                  {props.whenLabel}
                </span>
                {props.phoneCompact ? (
                  <span aria-hidden className="inline-block first-letter:uppercase sm:hidden">
                    {props.whenAloneLabel}
                  </span>
                ) : null}
              </p>
              {props.city ? (
                <Venue
                  className={cn(
                    featured && props.venueLine && "lg:hidden",
                    compact && "lg:text-small lg:leading-tight",
                  )}
                >
                  {props.city}
                </Venue>
              ) : null}
              {featured && props.venueLine ? (
                <Venue className="hidden text-sm leading-tight lg:flex">{props.venueLine}</Venue>
              ) : null}
              {props.tags.length || props.stateLabel ? (
                <ul className="mt-1 flex flex-wrap gap-1">
                  {props.stateLabel ? (
                    <li>
                      <Badge>{props.stateLabel}</Badge>
                    </li>
                  ) : null}
                  {props.tags.map((tag) => (
                    <li key={tag} className="max-w-full min-w-0">
                      <Badge variant={tagVariant} className="max-w-full shrink">
                        <span className="truncate">{tag}</span>
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : null}
              {props.reason ? (
                <p
                  className={cn(
                    "mt-0.5 flex items-center gap-1 text-xs font-medium",
                    props.tone === "default" && "text-muted-foreground",
                  )}
                >
                  <SparklesIcon aria-hidden className="size-3.25 shrink-0" />
                  {props.reason}
                </p>
              ) : null}
            </div>
            <DateBadge
              aria-hidden
              day={props.day}
              month={props.month}
              {...(props.desktopLayout
                ? { desktopSize: props.desktopLayout === "featured" ? "featured" : "compact" }
                : {})}
              className={cn(
                props.tone !== "default" && "bg-card",
                props.phoneCompact && "max-sm:hidden",
              )}
            />
          </div>
        </Link>
      );
    }
    default: {
      const exhaustive: never = props;
      return exhaustive;
    }
  }
}
