"use server";

import { z } from "zod";

import { requireUser } from "@/lib/authz";
import { IMAGE_KINDS } from "@/lib/cloudinary/media";
import { verifyUpload } from "@/lib/cloudinary/server";
import { serverEnv } from "@/lib/env";
import { fail } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";

/**
 * Stands in for the actions that will save a public ID (organizer logo, event cover):
 * the asset is verified before anything is stored. Not available in production.
 */
export const verifyDemoUploadAction = createSafeAction({
  name: "dev.verifyUpload",
  schema: z.object({ kind: z.enum(IMAGE_KINDS), publicId: z.string().max(200) }),
  guard: async () => (serverEnv.APP_ENV === "production" ? fail("FORBIDDEN") : requireUser()),
  handler: ({ kind, publicId }, { userId }) =>
    userId ? verifyUpload(kind, publicId, userId) : Promise.resolve(fail("UNAUTHENTICATED")),
});
