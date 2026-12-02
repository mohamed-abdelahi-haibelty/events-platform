import { APP_NAME } from "@/lib/config";

import { Logo } from "./logo";
import { Wordmark } from "./wordmark";

/**
 * The header logo: the ticket mascot and the Events.mr wordmark, named once for
 * assistive technology. Server-only by use: the wordmark path stays out of client
 * bundles, which draw the mascot alone.
 */
export function BrandLogo({
  label = APP_NAME,
  logoSize,
  className,
}: {
  label?: string;
  /** Mascot width in px (default 34; the workspace sidebars use 32). */
  logoSize?: number;
  className?: string;
}) {
  return (
    <span
      className={["inline-flex max-w-full min-w-0 items-center gap-2", className]
        .filter(Boolean)
        .join(" ")}
    >
      <Logo decorative {...(logoSize ? { size: logoSize } : {})} />
      {/* Full size is 19 px high; a crowded phone header lets it shrink to the 90 px floor. */}
      <Wordmark label={label} className="h-auto w-43 min-w-22.5 shrink" />
    </span>
  );
}
