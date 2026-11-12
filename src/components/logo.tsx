import { APP_NAME } from "@/lib/config";

/**
 * Joins class names without the token-aware merger: the logo is also drawn by client
 * components (error boundaries) shipped with every page, and its classes never conflict.
 */
const join = (...classes: (string | undefined)[]) => classes.filter(Boolean).join(" ");

type LogoMotion = "none" | "idle" | "bob" | "pop";

type LogoProps = {
  /** Mascot width in px (minimum 32). */
  size?: number;
  /** Shows the wordmark (display 800, 20px) after the mascot. */
  withWordmark?: boolean;
  /** `celebrate` (white body, peach shoes) is for success moments only. */
  variant?: "default" | "celebrate";
  /** `idle` waves and blinks, `bob` floats (hero tiles), `pop` springs in (success). */
  motion?: LogoMotion;
  /** Accessible name and wordmark text. */
  label?: string;
  className?: string;
};

const motionClasses: Record<LogoMotion, string> = {
  none: "",
  idle: "logo-idle",
  bob: "logo-idle logo-bob",
  pop: "animate-pop",
};

const MIN_SIZE = 32;
const VIEWBOX_WIDTH = 124;
const VIEWBOX_HEIGHT = 139;

/**
 * The ticket mascot, inlined from the brand SVG with colours taken from the tokens.
 * Never recolour it, never place it on a lime tile or on a paid custom card.
 */
export function Logo({
  size = 34,
  withWordmark = false,
  variant = "default",
  motion = "none",
  label = APP_NAME,
  className,
}: LogoProps) {
  const width = Math.max(size, MIN_SIZE);
  const height = Math.round((width * VIEWBOX_HEIGHT) / VIEWBOX_WIDTH);
  const isCelebrate = variant === "celebrate";
  const mascot = (
    <svg
      viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
      width={width}
      height={height}
      className={join("shrink-0 overflow-visible", motionClasses[motion])}
      {...(withWordmark ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
      fill="none"
    >
      <g className="stroke-foreground" strokeLinecap="round">
        <path d="M28 70 Q8 76 12 96" strokeWidth={4.5} />
        <circle cx="12" cy="100" r="7.5" className="fill-card" strokeWidth={3} />
        <g className="logo-arm">
          <path d="M96 62 Q114 50 112 30" strokeWidth={4.5} />
          <circle cx="112" cy="26" r="7.5" className="fill-card" strokeWidth={3} />
        </g>
        <path d="M50 112 Q49 124 42 130" strokeWidth={4.5} />
        <path d="M74 112 Q75 124 82 130" strokeWidth={4.5} />
        <ellipse
          cx="38"
          cy="132"
          rx="10"
          ry="5.5"
          className={isCelebrate ? "fill-brand-peach" : "fill-brand-sky"}
          strokeWidth={2.5}
        />
        <ellipse
          cx="86"
          cy="132"
          rx="10"
          ry="5.5"
          className={isCelebrate ? "fill-brand-peach" : "fill-brand-sky"}
          strokeWidth={2.5}
        />
        <path
          d="M36 20 h52 a10 10 0 0 1 10 10 v14 a10 10 0 0 0 0 20 v38 a10 10 0 0 1 -10 10 h-52 a10 10 0 0 1 -10 -10 v-38 a10 10 0 0 0 0 -20 v-14 a10 10 0 0 1 10 -10z"
          className={isCelebrate ? "fill-card" : "fill-brand-lime"}
          strokeWidth={3.5}
          strokeLinejoin="round"
        />
        <path d="M30 86 h64" strokeWidth={2.5} strokeDasharray="4 5" />
        <path d="M55 60 q3.5 4 7 0 q3.5 4 7 0" strokeWidth={2.6} strokeLinejoin="round" />
      </g>
      <g className="logo-eyes">
        <ellipse cx="50" cy="50" rx="4.6" ry="5.3" className="fill-foreground" />
        <circle cx="51.4" cy="48.2" r="1.5" className="fill-card" />
        <ellipse cx="74" cy="50" rx="4.6" ry="5.3" className="fill-foreground" />
        <circle cx="75.4" cy="48.2" r="1.5" className="fill-card" />
      </g>
      <ellipse cx="41" cy="62" rx="5.5" ry="3.2" className="fill-brand-peach" />
      <ellipse cx="83" cy="62" rx="5.5" ry="3.2" className="fill-brand-peach" />
      <text
        x="62"
        y="105"
        textAnchor="middle"
        fontWeight={800}
        fontSize={13}
        className="fill-foreground [font-family:var(--font-jakarta),sans-serif]"
      >
        {/* eslint-disable react/jsx-no-literals -- lettering drawn on the mascot's stub: artwork, identical in every language */}
        HEC
        {/* eslint-enable react/jsx-no-literals */}
      </text>
    </svg>
  );

  if (!withWordmark) {
    return <span className={join("inline-flex", className)}>{mascot}</span>;
  }
  return (
    <span className={join("inline-flex items-center gap-2", className)}>
      {mascot}
      <span className="font-display text-xl leading-none font-extrabold tracking-[-0.02em]">
        {label}
      </span>
    </span>
  );
}
