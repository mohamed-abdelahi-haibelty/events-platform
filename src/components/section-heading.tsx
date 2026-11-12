import { cn } from "@/lib/utils";
import type { Route } from "next";
import Link from "next/link";

type SectionHeadingProps = {
  title: string;
  /** "Tout voir" link on the end side. */
  link?: { href: Route; label: string };
  /** Heading level; sections are h2, sections inside a tile can be h3. */
  as?: "h2" | "h3";
  className?: string;
};

/** Section title (`text-h2`) with an optional "see all" link (sans 12/700). */
export function SectionHeading({
  title,
  link,
  as: Heading = "h2",
  className,
}: SectionHeadingProps) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3", className)}>
      <Heading className="font-display text-h2">{title}</Heading>
      {link ? (
        <Link
          href={link.href}
          className="inline-flex min-h-11 shrink-0 items-center text-xs font-bold underline-offset-4 hover:underline focus-visible:rounded-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {link.label}
        </Link>
      ) : null}
    </div>
  );
}
