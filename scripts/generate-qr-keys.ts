/**
 * Generates an Ed25519 key pair for signed QR codes and prints the three environment
 * lines. Redirect the output into a file and set each value with the provider CLI;
 * never paste the private key into a chat, a ticket or a log.
 *
 *   pnpm exec tsx scripts/generate-qr-keys.ts --kid p2611 > qr-keys.env
 *
 * Rotation: give the new key a new id, set it as the signing key, and put its public
 * key first in NEXT_PUBLIC_QR_PUBLIC_KEYS while keeping the old ones (comma separated)
 * until every card signed with them has expired.
 */
import { parseArgs } from "node:util";

import { encodeBase64Url } from "../src/lib/qr/token";

async function main() {
  const { values } = parseArgs({ options: { kid: { type: "string" } } });
  const kid = values.kid ?? "";
  if (!/^[A-Za-z0-9]{1,16}$/.test(kid))
    throw new Error("Pass --kid with 1–16 letters or digits (one id per environment and key).");
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const privateKey = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  process.stdout.write(
    [
      `QR_SIGNING_KEY_ID=${kid}`,
      `QR_SIGNING_PRIVATE_KEY=${encodeBase64Url(privateKey)}`,
      `NEXT_PUBLIC_QR_PUBLIC_KEYS=${kid}:${encodeBase64Url(publicKey)}`,
      "",
    ].join("\n"),
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Key generation failed.");
  process.exitCode = 1;
});
