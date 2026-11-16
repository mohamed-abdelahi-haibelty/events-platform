import { z } from "zod";

import { MEDIA } from "../config";
import { signParams, type CloudinaryCredentials } from "./signature";

/**
 * Minimal Cloudinary Admin/Upload API client over fetch (no SDK). Credentials are
 * passed in so the server wrapper and the setup scripts share it. Never logs values.
 */
export class CloudinaryApiError extends Error {
  override name = "CloudinaryApiError";
  constructor(
    readonly status: number,
    readonly operation: string,
  ) {
    super(`Cloudinary ${operation} failed with status ${status}`);
  }
}

type Body = Record<string, string | number | boolean>;

async function request(
  credentials: CloudinaryCredentials,
  operation: string,
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: Body,
) {
  const response = await fetch(`https://api.cloudinary.com/v1_1/${credentials.cloudName}/${path}`, {
    method,
    headers: {
      Authorization: `Basic ${btoa(`${credentials.apiKey}:${credentials.apiSecret}`)}`,
    },
    ...(body
      ? {
          body: new URLSearchParams(
            Object.entries(body).map(([key, value]) => [key, String(value)]),
          ),
        }
      : {}),
    signal: AbortSignal.timeout(MEDIA.apiTimeoutMs),
  });
  return {
    status: response.status,
    json: (await response.json().catch(() => null)) as unknown,
    operation,
  };
}

function expectOk<T extends { status: number; operation: string }>(
  result: T,
  ...allowed: number[]
) {
  if (result.status !== 200 && !allowed.includes(result.status))
    throw new CloudinaryApiError(result.status, result.operation);
  return result;
}

/**
 * An optional response field: Cloudinary sends `null` as well as leaving a field out
 * (`next_cursor` is `null` on a folder's last page). Both read as `undefined`.
 */
function absent<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => value ?? undefined, schema.optional());
}

export const assetSchema = z.object({
  public_id: z.string(),
  asset_folder: absent(z.string()),
  resource_type: z.string(),
  type: z.string(),
  format: z.string(),
  bytes: z.number(),
  width: absent(z.number()),
  height: absent(z.number()),
  created_at: z.string(),
});
export type CloudinaryAsset = z.infer<typeof assetSchema>;

export async function getAsset(
  credentials: CloudinaryCredentials,
  publicId: string,
  type: "upload" | "authenticated",
): Promise<CloudinaryAsset | null> {
  const path = `resources/image/${type}/${publicId.split("/").map(encodeURIComponent).join("/")}`;
  const result = expectOk(await request(credentials, "get asset", "GET", path), 404);
  return result.status === 404 ? null : assetSchema.parse(result.json);
}

/** Deletes up to 100 assets of one delivery type in a single call. */
export async function deleteAssets(
  credentials: CloudinaryCredentials,
  publicIds: readonly string[],
  type: "upload" | "authenticated",
) {
  if (publicIds.length === 0) return 0;
  if (publicIds.length > MEDIA.deleteBatchSize) throw new Error("Too many assets in one delete");
  const query = publicIds.map((id) => `public_ids[]=${encodeURIComponent(id)}`).join("&");
  const result = expectOk(
    await request(credentials, "delete assets", "DELETE", `resources/image/${type}?${query}`),
  );
  const deleted = z
    .object({ deleted: z.record(z.string(), z.string()) })
    .parse(result.json).deleted;
  return Object.values(deleted).filter((outcome) => outcome === "deleted").length;
}

const folderPageSchema = z.object({
  resources: z.array(assetSchema),
  next_cursor: absent(z.string()),
});

/** One page of an asset folder (all delivery types). */
export async function listAssetFolder(
  credentials: CloudinaryCredentials,
  folder: string,
  options: { cursor?: string; maxResults: number },
) {
  const query = new URLSearchParams({
    asset_folder: folder,
    max_results: String(options.maxResults),
    ...(options.cursor ? { next_cursor: options.cursor } : {}),
  });
  const result = expectOk(
    await request(credentials, "list folder", "GET", `resources/by_asset_folder?${query}`),
  );
  return folderPageSchema.parse(result.json);
}

export async function getUsage(credentials: CloudinaryCredentials) {
  const result = expectOk(await request(credentials, "usage", "GET", "usage"));
  const metric = z.object({ usage: absent(z.number()), credits_usage: absent(z.number()) });
  return z
    .object({
      plan: z.string(),
      credits: z.object({ usage: z.number(), limit: z.number(), used_percent: z.number() }),
      transformations: metric,
      storage: metric,
      bandwidth: metric,
      resources: z.number(),
      derived_resources: absent(z.number()),
    })
    .parse(result.json);
}

export async function upsertUploadPreset(
  credentials: CloudinaryCredentials,
  name: string,
  settings: Body,
) {
  const existing = await request(credentials, "get preset", "GET", `upload_presets/${name}`);
  if (existing.status === 200) {
    expectOk(
      await request(credentials, "update preset", "PUT", `upload_presets/${name}`, settings),
    );
    return "updated" as const;
  }
  expectOk(existing, 404);
  expectOk(
    await request(credentials, "create preset", "POST", "upload_presets", { name, ...settings }),
  );
  return "created" as const;
}

/** Creates or updates a named transformation and allows it under strict transformations. */
export async function upsertNamedTransformation(
  credentials: CloudinaryCredentials,
  name: string,
  definition: string,
) {
  const path = `transformations/t_${name}`;
  const existing = await request(credentials, "get transformation", "GET", path);
  if (existing.status === 200) {
    expectOk(
      await request(credentials, "update transformation", "PUT", path, {
        unsafe_update: definition,
        allowed_for_strict: true,
      }),
    );
    return "updated" as const;
  }
  expectOk(existing, 404);
  expectOk(
    await request(credentials, "create transformation", "POST", `transformations/${name}`, {
      transformation: definition,
      allowed_for_strict: true,
    }),
  );
  return "created" as const;
}

/** Allows one exact transformation chain (for example `t_cover_card/f_auto`) under strict mode. */
export async function allowForStrict(credentials: CloudinaryCredentials, chain: string) {
  expectOk(
    await request(
      credentials,
      "allow transformation",
      "PUT",
      `transformations/${encodeURIComponent(chain)}`,
      {
        allowed_for_strict: true,
      },
    ),
  );
}

export async function createFolder(credentials: CloudinaryCredentials, path: string) {
  expectOk(await request(credentials, "create folder", "POST", `folders/${path}`));
}

/** Server-side signed upload with a fixed public ID (seed images only). */
export async function uploadFixedAsset(
  credentials: CloudinaryCredentials,
  file: Blob,
  params: { asset_folder: string; public_id: string; upload_preset: string },
) {
  const signed = { ...params, timestamp: Math.floor(Date.now() / 1000) };
  const form = new FormData();
  for (const [key, value] of Object.entries(signed)) form.set(key, String(value));
  form.set("api_key", credentials.apiKey);
  form.set("signature", signParams(signed, credentials.apiSecret));
  form.set("file", file);
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${credentials.cloudName}/image/upload`,
    { method: "POST", body: form, signal: AbortSignal.timeout(MEDIA.uploadTimeoutMs) },
  );
  if (!response.ok) throw new CloudinaryApiError(response.status, "upload");
  return assetSchema.parse(await response.json());
}
