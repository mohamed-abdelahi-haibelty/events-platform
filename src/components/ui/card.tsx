import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import type * as React from "react";

/**
 * Card is the design's Tile: flat, no border, no shadow, radius 20. `tone` picks the
 * surface (text colour follows it); `span` places it in the 2-column tile grid;
 * `padding: image` is the 8px padding used around an image inside a tile.
 */
const cardVariants = cva("group/card flex flex-col gap-3 rounded-lg", {
  variants: {
    tone: {
      default: "bg-card text-card-foreground",
      primary: "bg-primary text-primary-foreground",
      lime: "bg-brand-lime text-foreground",
      peach: "bg-brand-peach text-foreground",
      sky: "bg-brand-sky text-foreground",
      green: "bg-brand-green text-success-foreground",
      muted: "bg-muted text-foreground",
    },
    span: {
      auto: "",
      1: "col-span-1",
      2: "col-span-2",
      full: "col-span-full",
    },
    padding: {
      default: "p-tile",
      image: "p-2",
      none: "",
    },
  },
  defaultVariants: {
    tone: "default",
    span: "auto",
    padding: "default",
  },
});

type CardTone = NonNullable<VariantProps<typeof cardVariants>["tone"]>;

function Card({
  className,
  tone,
  span,
  padding,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof cardVariants>) {
  return (
    <div
      data-slot="card"
      data-tone={tone ?? "default"}
      className={cn(cardVariants({ tone, span, padding }), className)}
      {...props}
    />
  );
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "grid auto-rows-min items-start gap-1 has-data-[slot=card-action]:grid-cols-[1fr_auto]",
        className,
      )}
      {...props}
    />
  );
}

/** Tile title: display font, `text-h3`. */
function CardTitle({ className, ...props }: React.ComponentProps<"h3">) {
  return <h3 data-slot="card-title" className={cn("font-display text-h3", className)} {...props} />;
}

function CardDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="card-description"
      className={cn(
        "text-small text-muted-foreground group-data-[tone=green]/card:text-border group-data-[tone=primary]/card:text-on-primary-muted",
        className,
      )}
      {...props}
    />
  );
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn("col-start-2 row-span-2 row-start-1 self-start justify-self-end", className)}
      {...props}
    />
  );
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="card-content" className={cn("flex flex-col gap-3", className)} {...props} />
  );
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="card-footer" className={cn("flex items-center gap-2", className)} {...props} />
  );
}

/** Accent colours in the order repeating tiles use them: peach → sky → lime. */
const ACCENT_TONES = ["peach", "sky", "lime"] as const satisfies readonly CardTone[];

export {
  ACCENT_TONES,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  cardVariants,
};
export type { CardTone };
