import "server-only";

import { fail } from "../errors/result";
import { ownsUploadName } from "./upload-owner";
import { serverEnv } from "../env";
import { deleteAssets, getAsset } from "./admin";
import { MEDIA_KIND_RULES, mediaFolder, parsePublicId, type MediaKind } from "./media";
import {
  signedPrivateUrl as signPrivateUrl,
  signUpload as signUploadFor,
  type CloudinaryCredentials,
} from "./signature";
import { verifyUpload as verify } from "./verify";

/** Server credentials; a missing variable is a deployment error, not an expected failure. */
export function serverCredentials(): CloudinaryCredentials {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = serverEnv;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET)
    throw new Error("Cloudinary is not configured");
  return {
    cloudName: CLOUDINARY_CLOUD_NAME,
    apiKey: CLOUDINARY_API_KEY,
    apiSecret: CLOUDINARY_API_SECRET,
  };
}

/** Upload signature bound to this environment's folder and the kind's preset. */
export function signUpload(kind: unknown, userId: string) {
  return signUploadFor(kind, {
    appEnv: serverEnv.APP_ENV,
    credentials: serverCredentials(),
    userId,
  });
}

/**
 * Confirms an uploaded asset before its public ID is saved: right environment and
 * folder, right delivery type, allowed format and size. Call in the saving action.
 */
export async function verifyUpload(
  kind: MediaKind,
  publicId: string,
  userId: string,
  attachedPublicId?: string | null,
) {
  if (!parsePublicId(publicId)) return fail("VALIDATION_FAILED");
  const credentials = serverCredentials();
  const folder = mediaFolder(serverEnv.APP_ENV, kind);
  if (
    publicId !== attachedPublicId &&
    !ownsUploadName(folder, publicId, userId, credentials.apiSecret)
  )
    return fail("FORBIDDEN");
  return verify(kind, publicId, {
    appEnv: serverEnv.APP_ENV,
    getAsset: (id, type) => getAsset(credentials, id, type),
  });
}

/** Deletes one asset of this environment (replaced or removed images). */
export async function deleteAsset(publicId: string) {
  const parsed = parsePublicId(publicId);
  if (!parsed) throw new Error("Not a media public ID");
  const type = MEDIA_KIND_RULES[parsed.kind].delivery;
  return (await deleteAssets(serverCredentials(), [publicId], type)) === 1;
}

/** Short-lived link to a private document. Authorize the reader before calling. */
export function signedPrivateUrl(publicId: string, format: string, ttlSeconds: number) {
  return signPrivateUrl(publicId, format, ttlSeconds, {
    credentials: serverCredentials(),
    appEnv: serverEnv.APP_ENV,
  });
}
