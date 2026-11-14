import "server-only";

import { serverEnv } from "../env";
import { deleteAssets, getAsset } from "./admin";
import { MEDIA_KIND_RULES, parsePublicId, type MediaKind } from "./media";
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
export function signUpload(kind: unknown) {
  return signUploadFor(kind, { appEnv: serverEnv.APP_ENV, credentials: serverCredentials() });
}

/**
 * Confirms an uploaded asset before its public ID is saved: right environment and
 * folder, right delivery type, allowed format and size. Call in the saving action.
 */
export function verifyUpload(kind: MediaKind, publicId: unknown) {
  const credentials = serverCredentials();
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
