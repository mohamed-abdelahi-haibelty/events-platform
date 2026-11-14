import type * as React from "react";

import { Logo } from "@/components/logo";

type StatusTileProps = {
  /** The page's H1. */
  title: string;
  message: string;
  /** One action: a link or a button styled with `STATUS_TILE_ACTION_CLASSES`. */
  action: React.ReactNode;
  code?: string;
};

/** The ink 48px pill of the status tile, for a link or a button. */
export const STATUS_TILE_ACTION_CLASSES =
  "inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition-[translate,scale] duration-180 ease-out-soft hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none active:scale-97 motion-reduce:transition-none";

/**
 * Full-width white tile for error, not-found and offline screens (design: the offline
 * screen): the mascot, a title, one sentence and one action. No class merger, so error
 * boundaries can render it without shipping it to every page.
 */
export function StatusTile({ title, message, action, code }: StatusTileProps) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-lg bg-card px-5 py-7 text-center">
      {code ? (
        <p aria-hidden="true" className="font-display text-6xl font-extrabold">
          {code}
        </p>
      ) : null}
      <Logo size={92} motion="bob" />
      <h1 className="font-display text-h1">{title}</h1>
      <p className="max-w-sm text-sm font-medium text-muted-foreground">{message}</p>
      {action}
    </section>
  );
}
