/**
 * Idempotent Cloudinary account configuration: environment folders, signed upload
 * presets, named transformations (allowed under strict mode) and, for development and
 * preview, the synthetic seed covers. Safe to re-run: it creates or updates only.
 *
 *   pnpm cloudinary:setup            # presets, transformations, folders, seed covers
 *
 * Strict transformations and PDF delivery are account security settings with no API:
 * the script checks strict mode and prints what to switch on if needed.
 */
import { readFile } from "node:fs/promises";

import {
  allowForStrict,
  createFolder,
  getAsset,
  upsertNamedTransformation,
  upsertUploadPreset,
  uploadFixedAsset,
} from "../src/lib/cloudinary/admin";
import { MEDIA_KINDS, MEDIA_KIND_RULES } from "../src/lib/cloudinary/media";
import {
  MEDIA_FOLDERS,
  presetSettings,
  SEED_COVER_COUNT,
  seedCoverId,
} from "../src/lib/cloudinary/setup";
import {
  deliveryChain,
  NAMED_TRANSFORMATIONS,
  type NamedTransformation,
} from "../src/lib/cloudinary/variants";
import { credentialsFromEnv } from "./cloudinary-credentials";

async function main() {
  const credentials = credentialsFromEnv();

  for (const folder of MEDIA_FOLDERS) await createFolder(credentials, folder);
  console.info(`Folders: ${MEDIA_FOLDERS.length} ensured.`);

  for (const kind of MEDIA_KINDS) {
    const outcome = await upsertUploadPreset(
      credentials,
      MEDIA_KIND_RULES[kind].preset,
      presetSettings(kind),
    );
    console.info(`Preset ${kind}: ${outcome}.`);
  }

  for (const [name, definition] of Object.entries(NAMED_TRANSFORMATIONS)) {
    const outcome = await upsertNamedTransformation(credentials, name, definition);
    const chain = deliveryChain(name as NamedTransformation);
    if (chain !== `t_${name}`) await allowForStrict(credentials, chain);
    console.info(`Transformation t_${name}: ${outcome}; delivered as ${chain}.`);
  }

  for (const env of ["dev", "preview"] as const) {
    const folder = `${env}/event_cover`;
    for (let index = 0; index < SEED_COVER_COUNT; index += 1) {
      const id = seedCoverId(index);
      if (await getAsset(credentials, `${folder}/${id}`, "upload")) continue;
      const file = new Blob([await readFile(`scripts/assets/seed-covers/cover-${index + 1}.jpg`)], {
        type: "image/jpeg",
      });
      await uploadFixedAsset(credentials, file, {
        asset_folder: folder,
        public_id: id,
        upload_preset: MEDIA_KIND_RULES.event_cover.preset,
      });
      console.info(`Seed cover ${folder}/${id}: uploaded.`);
    }
  }

  // An unlisted transformation must fail; a named one must work.
  const base = `https://res.cloudinary.com/${credentials.cloudName}/image/upload`;
  const sample = `dev/event_cover/${seedCoverId(0)}`;
  const named = await fetch(`${base}/${deliveryChain("cover_card")}/${sample}`);
  const unlisted = await fetch(`${base}/w_123,h_77,c_fill/${sample}`);
  console.info(`Named variant: HTTP ${named.status}. Unlisted variant: HTTP ${unlisted.status}.`);
  if (unlisted.ok) {
    console.warn(
      "Strict transformations are OFF. Turn on Settings → Security → Strict transformations " +
        "in the Cloudinary console, then re-run this script.",
    );
    process.exitCode = 2;
  } else {
    console.info("Strict transformations: on.");
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Cloudinary setup failed.");
  process.exitCode = 1;
});
