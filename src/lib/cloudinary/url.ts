import { parsePublicId } from "./media";
import {
  deliveryChain,
  FAMILY_KIND,
  type NamedTransformation,
  type VariantFamily,
} from "./variants";

// Read as the inlined public variable, not through `publicEnv`: this module is in the
// image loader of every page with an image, and the env schema would ship Zod to the
// browser. `next.config.ts` validates the value at build time.
function cloudName() {
  const name = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  if (!name) throw new Error("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME is not set");
  return name;
}

/** A public delivery URL through one named transformation. Never a free-form one. */
export function deliveryUrl(transformation: NamedTransformation, publicId: string) {
  const parsed = parsePublicId(publicId);
  if (!parsed || parsed.kind === "private_document") throw new Error("Not a public media ID");
  return `https://res.cloudinary.com/${cloudName()}/image/upload/${deliveryChain(transformation)}/${publicId}`;
}

/** `next/image` source for a public ID: `<family>:<publicId>`, read by the loader. */
export function imageSource(family: VariantFamily, publicId: string) {
  return `${family}:${publicId}`;
}

export function parseImageSource(src: string) {
  const separator = src.indexOf(":");
  const family = src.slice(0, separator);
  const publicId = src.slice(separator + 1);
  if (separator < 1 || !Object.hasOwn(FAMILY_KIND, family)) return null;
  const parsed = parsePublicId(publicId);
  if (!parsed || parsed.kind !== FAMILY_KIND[family as VariantFamily]) return null;
  return { family: family as VariantFamily, publicId };
}

/** Open Graph image for an event cover: 1200 × 630 JPEG under 300 kB. */
export function ogImageUrl(publicId: string) {
  return deliveryUrl("og_image", publicId);
}
