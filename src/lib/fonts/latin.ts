import { Inter, Plus_Jakarta_Sans } from "next/font/google";

/** Display font (headings, primary buttons, stats). Self-hosted at build time. */
export const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  display: "swap",
  variable: "--font-jakarta",
});

/** Body and UI font. Variable font: one file covers 400–700. */
export const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

/** Class names that define the Latin font variables; set once on `<html>`. */
export const latinFontVariables = `${jakarta.variable} ${inter.variable}`;
