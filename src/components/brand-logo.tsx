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
    <span className={["inline-flex items-center gap-2", className].filter(Boolean).join(" ")}>
      <Logo decorative />
      <Wordmark label={label} />
    </span>
  );
}
