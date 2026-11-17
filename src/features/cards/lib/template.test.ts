import { expect, test } from "vitest";

import { cardTemplateConfigSchema, STANDARD_CARD_TEMPLATE, templateConfigOf } from "./template";

test("the standard template has both logo slots: platform and organizer", () => {
  expect(STANDARD_CARD_TEMPLATE.config.logoSlots).toEqual({ platform: true, organizer: true });
  expect(cardTemplateConfigSchema.parse(STANDARD_CARD_TEMPLATE.config)).toEqual(
    STANDARD_CARD_TEMPLATE.config,
  );
});

test("a stored config is read through the schema", () => {
  const config = {
    layout: "standard",
    palette: "citron",
    logoSlots: { platform: true, organizer: false },
  };
  expect(templateConfigOf(config)).toEqual(config);
});

test("an unreadable config falls back to the standard card, so a card always renders", () => {
  expect(templateConfigOf({ layout: "poster" })).toEqual(STANDARD_CARD_TEMPLATE.config);
  expect(templateConfigOf(null)).toEqual(STANDARD_CARD_TEMPLATE.config);
});
