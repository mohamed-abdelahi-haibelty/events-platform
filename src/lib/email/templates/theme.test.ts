import { readFileSync } from "node:fs";

import { expect, test } from "vitest";

import { EMAIL_THEME_TOKENS, emailTheme } from "./theme";

test("email colours equal their design tokens in globals.css", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  for (const [name, token] of Object.entries(EMAIL_THEME_TOKENS)) {
    const value = new RegExp(`^\\s*${token}:\\s*(#[0-9a-f]+)\\s*;`, "im").exec(css)?.[1];
    expect(value?.toLowerCase(), token).toBe(emailTheme[name as keyof typeof EMAIL_THEME_TOKENS]);
  }
});
