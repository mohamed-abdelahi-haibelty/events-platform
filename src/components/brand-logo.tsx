import { APP_NAME } from "@/lib/config";

import { Logo } from "./logo";
import { Wordmark } from "./wordmark";

/**
 * The header logo: the ticket mascot and the Events.mr wordmark, named once for
 * assistive technology. Server-only by use: the wordmark path stays out of client
 * bundles, which draw the mascot alone.
 */
export function BrandLogo({ label = APP_NAME, className }: { label?: string; className?: string }) {
  return (
    <span
      className={["inline-flex max-w-full min-w-0 items-center gap-2", className]
        .filter(Boolean)
        .join(" ")}
    >
      <Logo decorative />
      {/* Full size is 19 px high; a crowded phone header lets it shrink to the 90 px floor. */}
      <Wordmark label={label} className="h-auto w-43 min-w-22.5 shrink" />
    </span>
  );
}
