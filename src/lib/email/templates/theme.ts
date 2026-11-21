/**
 * Design tokens as literal values: email clients do not support CSS variables. Each
 * value must equal its token in `src/app/globals.css`; `theme.test.ts` enforces it.
 */
/* eslint-disable no-restricted-syntax -- email HTML cannot read CSS variables; values are checked against globals.css by theme.test.ts */
export const emailTheme = {
  canvas: "#efeee9",
  ink: "#18181b",
  tile: "#ffffff",
  surface: "#f7f7f4",
  muted: "#52525b",
  accent: "#c8f169",
  sky: "#a9d8ff",
  peach: "#ffc2a1",
  line: "#e4e4e7",
  onInk: "#d4d4d8",
  organizerLogoSurface: "#767676",
  tileRadius: "24px",
  blockRadius: "18px",
  /** Web fonts are not loaded in email; these are the closest widely installed stacks. */
  fontLatin: "'Inter', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontLatinDisplay:
    "'Plus Jakarta Sans', 'Inter', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  fontArabic:
    "'Thmanyah Sans', 'Segoe UI', Tahoma, 'Geeza Pro', 'Noto Sans Arabic', Arial, sans-serif",
} as const;
/* eslint-enable no-restricted-syntax */

/** The `globals.css` token each colour above mirrors. */
export const EMAIL_THEME_TOKENS = {
  canvas: "--background",
  ink: "--foreground",
  tile: "--card",
  surface: "--muted",
  muted: "--muted-foreground",
  accent: "--accent",
  sky: "--brand-sky",
  peach: "--brand-peach",
  line: "--border",
  onInk: "--on-primary-muted",
  organizerLogoSurface: "--organizer-logo-surface",
} as const satisfies Partial<Record<keyof typeof emailTheme, string>>;
