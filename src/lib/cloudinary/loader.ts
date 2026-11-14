"use client";

import { deliveryUrl, parseImageSource } from "./url";
import { variantFor } from "./variants";

/**
 * `next/image` loader (`images.loaderFile` in `next.config.ts`). Maps the requested
 * width to the fixed variant list, so no page can ask Cloudinary for an unplanned
 * transformation, and nothing goes through Vercel image optimization.
 */
export default function cloudinaryLoader({
  src,
  width,
}: {
  src: string;
  width: number;
  quality?: number;
}) {
  const source = parseImageSource(src);
  if (!source) throw new Error("Images must use <CloudImage> with a media public ID");
  return deliveryUrl(variantFor(source.family, width), source.publicId);
}
