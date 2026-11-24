import { createHash } from "node:crypto";

import { createUploadName } from "./upload-owner";

import { MEDIA } from "../config";
import { fail, ok } from "../errors/result";
import {
  isMediaKind,
  MEDIA_KIND_RULES,
  mediaFolder,
  parsePublicId,
  envFolder,
  type AppEnv,
} from "./media";

export type CloudinaryCredentials = { cloudName: string; apiKey: string; apiSecret: string };

type Params = Record<string, string | number>;

/** Cloudinary request signature: sorted `key=value` pairs joined by `&`, plus the secret, SHA-1. */
export function signParams(params: Params, apiSecret: string) {
  const payload = Object.keys(params)
    .filter((key) => params[key] !== "")
    .toSorted()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return createHash("sha1")
    .update(payload + apiSecret)
    .digest("hex");
}

const seconds = (date: Date) => Math.floor(date.getTime() / 1000);

/**
 * A signature for one direct browser upload. The preset and the environment's folder
 * are signed, so the browser cannot change where the file lands or how it is stored.
 * Cloudinary accepts a signature for one hour after its timestamp.
 */
export function signUpload(
  kind: unknown,
  options: { appEnv: AppEnv; credentials: CloudinaryCredentials; userId: string; now?: Date },
) {
  if (!isMediaKind(kind)) return fail("VALIDATION_FAILED");
  const folder = mediaFolder(options.appEnv, kind);
  const params = {
    asset_folder: folder,
    public_id: createUploadName(folder, options.userId, options.credentials.apiSecret),
    overwrite: "false",
    timestamp: seconds(options.now ?? new Date()),
    upload_preset: MEDIA_KIND_RULES[kind].preset,
  };
  return ok({
    uploadUrl: `https://api.cloudinary.com/v1_1/${options.credentials.cloudName}/image/upload`,
    apiKey: options.credentials.apiKey,
    params,
    signature: signParams(params, options.credentials.apiSecret),
  });
}

/**
 * A short-lived link to a private document (authenticated delivery). Call only after
 * authorizing the reader; the link expires after `ttlSeconds` (capped).
 */
export function signedPrivateUrl(
  publicId: string,
  format: string,
  ttlSeconds: number,
  options: { credentials: CloudinaryCredentials; now?: Date; appEnv?: AppEnv },
) {
  const parsed = parsePublicId(publicId);
  if (
    parsed?.kind !== "private_document" ||
    (options.appEnv && parsed.envFolder !== envFolder(options.appEnv)) ||
    !MEDIA_KIND_RULES.private_document.formats.includes(format)
  )
    throw new Error("Not a private document of this environment");
  const now = seconds(options.now ?? new Date());
  const params = {
    public_id: publicId,
    type: "authenticated",
    format,
    expires_at: now + Math.min(Math.max(1, Math.floor(ttlSeconds)), MEDIA.privateUrlMaxSeconds),
    timestamp: now,
  };
  const query = new URLSearchParams({
    ...Object.fromEntries(Object.entries(params).map(([key, value]) => [key, String(value)])),
    api_key: options.credentials.apiKey,
    signature: signParams(params, options.credentials.apiSecret),
  });
  return `https://api.cloudinary.com/v1_1/${options.credentials.cloudName}/image/download?${query}`;
}
