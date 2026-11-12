import { createCn } from "cn/config";

/**
 * Class-name merger that knows the design tokens defined in `src/app/globals.css`.
 * Without this, `text-caption` would be read as a colour and silently dropped when a
 * `text-foreground` follows it, and `p-tile` would not override `p-2`.
 * Keep these lists in sync with the `@theme` blocks in globals.css.
 */
export const cn = createCn({
  extend: {
    theme: {
      spacing: ["gutter", "tile"],
      container: ["content"],
      shadow: ["sticky", "popover"],
      ease: ["out-soft"],
    },
    classGroups: {
      "font-size": [{ text: ["display", "h1", "h2", "h3", "stat", "body", "small", "caption"] }],
    },
  },
});
