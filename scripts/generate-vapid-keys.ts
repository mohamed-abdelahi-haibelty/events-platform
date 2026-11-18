/**
 * Generates a VAPID key pair for web push and prints the environment lines. One pair
 * per environment; redirect the output into a file and set each value with the
 * provider CLI. Never paste the private key into a chat, a ticket or a log.
 *
 *   pnpm exec tsx scripts/generate-vapid-keys.ts --subject mailto:contact@example.org > vapid.env
 *
 * Changing the pair invalidates every saved subscription: devices subscribe again the
 * next time the person turns notifications on.
 */
import { parseArgs } from "node:util";

import webpush from "web-push";

function main() {
  const { values } = parseArgs({ options: { subject: { type: "string" } } });
  const subject = values.subject ?? "";
  if (!/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/.test(subject))
    throw new Error("Pass --subject with a mailto: address or an https: URL.");
  const keys = webpush.generateVAPIDKeys();
  process.stdout.write(
    [
      `VAPID_PUBLIC_KEY=${keys.publicKey}`,
      `VAPID_PRIVATE_KEY=${keys.privateKey}`,
      `VAPID_SUBJECT=${subject}`,
      "",
    ].join("\n"),
  );
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Key generation failed.");
  process.exitCode = 1;
}
