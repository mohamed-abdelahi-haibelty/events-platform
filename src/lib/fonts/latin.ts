import { Inter, Plus_Jakarta_Sans } from "next/font/google";

/**
 * Display font (headings, primary buttons, stats). Self-hosted at build time. Not
 * preloaded: Arabic pages never use it, and on French pages the preload competed with
 * the cover image (the LCP element) on slow networks; it loads once CSS applies.
 */
export const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  display: "swap",
  preload: false,
  variable: "--font-jakarta",
});

/**
 * Body and UI font. Variable font: one file covers 400–700. Not preloaded: Arabic pages
 * never use it (their stack is Thmanyah), and a preload there competed with the cover
 * image on slow networks. French and English pages request it as soon as CSS applies.
 */
export const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  preload: false,
  variable: "--font-inter",
});

/** Class names that define the Latin font variables; set once on `<html>`. */
export const latinFontVariables = `${jakarta.variable} ${inter.variable}`;
