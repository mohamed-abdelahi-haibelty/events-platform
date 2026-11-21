import { MEDIA } from "../config";
import { fail, ok } from "../errors/result";
import type { CloudinaryAsset } from "./admin";
import {
  envFolder,
  MEDIA_KIND_RULES,
  mediaFolder,
  parsePublicId,
  type AppEnv,
  type MediaKind,
} from "./media";

type Deps = {
  appEnv: AppEnv;
  getAsset: (publicId: string, type: "upload" | "authenticated") => Promise<CloudinaryAsset | null>;
};

/**
 * Checks a public ID sent by a browser before it is stored. The ID must belong to this
 * environment and kind, and the asset must exist there with the expected delivery
 * type, an allowed format and size. Refused assets are left for the orphan cleanup.
 */
export async function verifyUpload(kind: MediaKind, publicId: unknown, deps: Deps) {
  const parsed = parsePublicId(publicId);
  if (!parsed || typeof publicId !== "string") return fail("VALIDATION_FAILED");
  if (parsed.envFolder !== envFolder(deps.appEnv) || parsed.kind !== kind) return fail("FORBIDDEN");
  const rule = MEDIA_KIND_RULES[kind];
  const asset = await deps.getAsset(publicId, rule.delivery);
  if (!asset) return fail("NOT_FOUND");
  if (asset.public_id !== publicId || asset.asset_folder !== mediaFolder(deps.appEnv, kind))
    return fail("FORBIDDEN");
  if (
    asset.type !== rule.delivery ||
    asset.resource_type !== "image" ||
    !rule.formats.includes(asset.format)
  )
    return fail("FILE_TYPE_NOT_ALLOWED");
  // Card artwork is stored at its exact print size (the documented resize exception);
  // its pixel size is checked against the template by `checkCardArtwork`.
  const edgeLimited = asset.format !== "pdf" && kind !== "card_artwork";
  if (
    asset.bytes > MEDIA.maxUploadBytes ||
    (edgeLimited && Math.max(asset.width ?? 0, asset.height ?? 0) > MEDIA.maxEdgePx)
  )
    return fail("FILE_TOO_LARGE");
  return ok({
    publicId,
    format: asset.format,
    bytes: asset.bytes,
    width: asset.width ?? 0,
    height: asset.height ?? 0,
  });
}
