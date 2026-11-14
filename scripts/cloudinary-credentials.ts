import "../src/db/load-env";

import type { CloudinaryCredentials } from "../src/lib/cloudinary/signature";

/** Reads the server credentials for command-line scripts. Values are never printed. */
export function credentialsFromEnv(): CloudinaryCredentials {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret)
    throw new Error("Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.");
  return { cloudName, apiKey, apiSecret };
}
