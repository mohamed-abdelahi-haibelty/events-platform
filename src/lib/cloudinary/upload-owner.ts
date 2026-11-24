import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const issuedName = /^v1-([a-f0-9]{32})-([a-f0-9]{32})$/;

function ownershipTag(folder: string, nonce: string, userId: string, secret: string) {
  return createHmac("sha256", secret)
    .update(JSON.stringify(["cloudinary-upload-v1", folder, nonce, userId]))
    .digest()
    .subarray(0, 16);
}

/** The public ID contains a random nonce and a tag unique to this upload. */
export function createUploadName(folder: string, userId: string, secret: string) {
  const nonce = randomBytes(16).toString("hex");
  return `v1-${nonce}-${ownershipTag(folder, nonce, userId, secret).toString("hex")}`;
}

export function ownsUploadName(folder: string, publicId: string, userId: string, secret: string) {
  if (!publicId.startsWith(`${folder}/`)) return false;
  const [, nonce, tag] = issuedName.exec(publicId.slice(folder.length + 1)) ?? [];
  return Boolean(
    nonce &&
    tag &&
    timingSafeEqual(Buffer.from(tag, "hex"), ownershipTag(folder, nonce, userId, secret)),
  );
}
