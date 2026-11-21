import { MEDIA } from "../config";
import { ENV_FOLDERS, MEDIA_KIND_RULES, MEDIA_KINDS, type MediaKind } from "./media";

/** Upload preset settings per kind (signed only; Cloudinary-generated unique IDs). */
export function presetSettings(kind: MediaKind) {
  const rule = MEDIA_KIND_RULES[kind];
  return {
    unsigned: false,
    type: rule.delivery,
    allowed_formats: rule.formats.join(","),
    use_asset_folder_as_public_id_prefix: true,
    unique_filename: true,
    use_filename: false,
    overwrite: false,
    // Stored-size cap: the browser already resized; this enforces it for any client.
    // PDFs are stored as uploaded (they are private and never transformed). Card
    // artwork keeps its exact print pixels: it is checked against the template instead.
    // An empty transformation clears the size cap a previous setup stored on the preset.
    ...(kind === "card_artwork"
      ? { transformation: "" }
      : kind === "private_document"
        ? {}
        : { transformation: `c_limit,w_${MEDIA.maxEdgePx},h_${MEDIA.maxEdgePx},q_auto:good` }),
  };
}

export const MEDIA_FOLDERS = ENV_FOLDERS.flatMap((env) =>
  MEDIA_KINDS.map((kind) => `${env}/${kind}`),
);

/** Fixed IDs of the synthetic seed covers (development and preview only). */
export const SEED_COVER_COUNT = 6;
export const seedCoverId = (index: number) => `seed-cover-${(index % SEED_COVER_COUNT) + 1}`;
