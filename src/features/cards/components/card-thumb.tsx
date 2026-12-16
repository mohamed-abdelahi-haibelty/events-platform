import type { CardTemplateConfig } from "../lib/template";
import type { CardView } from "../queries";
import { RegistrationCard } from "./registration-card";

/** The width a card has on a desktop card page, and the landscape width at the same height. */
export const CARD_WIDTH = { portrait: 420, landscape: 592 } as const;

export function orientationOf(template: CardTemplateConfig) {
  return "orientation" in template ? template.orientation : "portrait";
}

/**
 * A card laid out at its real width, then shrunk as a whole to `width`: what shows is
 * the participant's layout, only smaller. For thumbnails and side-by-side comparisons.
 */
export function CardThumb({
  card,
  width,
  sampleLogo = false,
}: {
  card: CardView;
  width: number;
  sampleLogo?: boolean;
}) {
  const base = CARD_WIDTH[orientationOf(card.template)];
  return (
    <div aria-hidden className="pointer-events-none select-none" style={{ width }}>
      <div style={{ width: base, zoom: width / base }}>
        <RegistrationCard card={card} preview={{ sampleLogo }} />
      </div>
    </div>
  );
}
