import { expect, test } from "vitest";

import { cardTemplateConfigSchema, resolveCardTemplate, STANDARD_CARD_TEMPLATE } from "./template";

const design = {
  version: 1,
  kind: "custom",
  showAgencyLogo: false,
  orientation: "portrait",
  colors: { background: "FFFFFF", text: "18181B", name: "18181B", accent: "0f766e" },
  artworkPublicId: null,
  logo: { position: "start", size: 48 },
  fields: {
    name: "top",
    title: "top",
    dates: "details",
    venue: "details",
    reference: "bottom",
    customLine: "hidden",
  },
  customLine: "",
  qr: { position: "end", frame: "accent", size: 128, quietZone: 4 },
} as const;
const editedStandard = { ...design, kind: "standard", showAgencyLogo: true } as const;
const eligible = {
  customCardEnabled: true,
  assigned: true,
  sameOrganizer: true,
  status: "approved",
  config: design,
};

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
  expect(cardTemplateConfigSchema.parse(config)).toEqual(config);
});

test("an unreadable config falls back to the standard card, so a card always renders", () => {
  expect(resolveCardTemplate({ layout: "poster" }, null)).toEqual(STANDARD_CARD_TEMPLATE.config);
  expect(resolveCardTemplate(null, null)).toEqual(STANDARD_CARD_TEMPLATE.config);
});

test.each([
  ["custom", true],
  ["standard", false],
] as const)("%s cannot save showAgencyLogo=%s", (kind, showAgencyLogo) => {
  expect(cardTemplateConfigSchema.safeParse({ ...design, kind, showAgencyLogo }).success).toBe(
    false,
  );
});

test("accepts versioned standard and custom designs", () => {
  expect(cardTemplateConfigSchema.parse(design)).toEqual(design);
  expect(
    cardTemplateConfigSchema.parse({ ...design, kind: "standard", showAgencyLogo: true }),
  ).toMatchObject({ kind: "standard", showAgencyLogo: true });
});

test.each([
  { colors: { ...design.colors, name: "aaaaaa" } },
  { colors: { ...design.colors, text: "aaaaaa" } },
  { qr: { ...design.qr, size: 119 } },
  { qr: { ...design.qr, quietZone: 3 } },
  { fields: { ...design.fields, name: "hidden" } },
  { artworkPublicId: "https://example.org/artwork.png" },
  { artworkPublicId: "dev/event_cover/image" },
  { version: 2 },
])("rejects an unsafe or unknown configuration %j", (overrides) => {
  expect(cardTemplateConfigSchema.safeParse({ ...design, ...overrides }).success).toBe(false);
});

test("checks contrast in either direction and accepts valid Cloudinary artwork", () => {
  const config = {
    ...design,
    colors: { background: "121212", text: "ffffff", name: "ffffff", accent: "aaaaaa" },
    artworkPublicId: "dev/card_artwork/example",
  };
  expect(cardTemplateConfigSchema.parse(config)).toEqual(config);
});

test.each([
  { customCardEnabled: false },
  { status: "draft" },
  { assigned: false },
  { sameOrganizer: false },
  { config: { ...design, version: 9 } },
  { config: { ...design, kind: "standard", showAgencyLogo: true } },
])("falls back to the edited standard card when custom eligibility fails %j", (overrides) => {
  expect(resolveCardTemplate(editedStandard, { ...eligible, ...overrides })).toEqual(
    editedStandard,
  );
});

test("resolves the assigned and approved template only for an active option and matching owner", () => {
  expect(resolveCardTemplate(editedStandard, eligible)).toEqual(design);
  expect(resolveCardTemplate(editedStandard, null)).toEqual(editedStandard);
  expect(resolveCardTemplate(design, null)).toEqual(STANDARD_CARD_TEMPLATE.config);
});

const plate = {
  version: 2,
  layout: "artwork_plate",
  kind: "custom",
  showAgencyLogo: false,
  orientation: "portrait",
  artworkPublicId: "dev/card_artwork/example",
  plate: { style: "white" },
  fields: { dateTime: true, freeLine: "Bring your ID" },
  qrSizeMm: 37,
} as const;

test("config v2 accepts the artwork plate and keeps v1 parsing", () => {
  expect(cardTemplateConfigSchema.parse(plate)).toEqual(plate);
  expect(cardTemplateConfigSchema.parse(design)).toEqual(design);
  expect(
    cardTemplateConfigSchema.parse({ ...plate, plate: { style: "accent", accent: "C8F169" } }),
  ).toMatchObject({ plate: { style: "accent" } });
});

test.each([
  ["accent plate under 4.5:1 with ink", { plate: { style: "accent", accent: "0f766e" } }],
  ["accent style without a colour", { plate: { style: "accent" } }],
  ["a colour on a non-accent style", { plate: { style: "white", accent: "C8F169" } }],
  ["a QR under 32 mm", { qrSizeMm: 31 }],
  ["a QR over 40 mm", { qrSizeMm: 41 }],
  ["the agency logo", { showAgencyLogo: true }],
  ["a free line over 40 characters", { fields: { dateTime: true, freeLine: "x".repeat(41) } }],
  ["artwork of another kind", { artworkPublicId: "dev/event_cover/example" }],
])("config v2 rejects %s", (_name, overrides) => {
  expect(cardTemplateConfigSchema.safeParse({ ...plate, ...overrides }).success).toBe(false);
});

test("an approved v2 template resolves for its event", () => {
  expect(resolveCardTemplate(null, { ...eligible, config: plate })).toEqual(plate);
});
