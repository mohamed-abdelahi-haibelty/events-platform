import type { CardColors } from "./design";

export function cardColor(hex: string) {
  return `#${hex}`;
}

export function cardColorStyle(colors: CardColors | null | undefined) {
  if (!colors) return undefined;
  return {
    backgroundColor: cardColor(colors.background),
    color: cardColor(colors.text),
    boxShadow: `inset 0 0 0 2px ${cardColor(colors.accent)}`,
  };
}
