import { APP_NAME } from "@/lib/config";

import { WORDMARK } from "./brand-paths";

const [, , VIEWBOX_WIDTH = 1, VIEWBOX_HEIGHT = 1] = WORDMARK.viewBox.split(" ").map(Number);

/** The brand rule: the wordmark is never drawn narrower than 90 px. */
const MIN_WIDTH = 90;

type WordmarkProps = {
  /** Height in px (19 in the headers). */
  height?: number;
  /** Accessible name. */
  label?: string;
  className?: string;
};

/**
 * The Events.mr wordmark, filled with the current text colour: ink on light surfaces,
 * `text-primary-foreground` or `text-brand-lime` on dark ones. Latin in every locale,
 * never mirrored. Never recolour it with the error or warning colours.
 */
export function Wordmark({ height = 19, label = APP_NAME, className }: WordmarkProps) {
  const width = Math.max(MIN_WIDTH, Math.round((height * VIEWBOX_WIDTH) / VIEWBOX_HEIGHT));
  return (
    <svg
      viewBox={WORDMARK.viewBox}
      width={width}
      height={Math.round((width * VIEWBOX_HEIGHT) / VIEWBOX_WIDTH)}
      role="img"
      aria-label={label}
      fill="currentColor"
      className={["shrink-0", className].filter(Boolean).join(" ")}
    >
      <path fillRule="evenodd" d={WORDMARK.d} />
    </svg>
  );
}
