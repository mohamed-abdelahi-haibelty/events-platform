import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

import { serverEnv } from "@/lib/env";

export const CLOUDFLARE_ORIGIN_HEADER = "x-events-edge";

function authenticatedCloudflareAddress(headers: Headers): string | undefined {
  const secret = serverEnv.CLOUDFLARE_ORIGIN_SECRET;
  const proof = headers.get(CLOUDFLARE_ORIGIN_HEADER);
  const address = headers.get("cf-connecting-ip");
  if (serverEnv.APP_ENV !== "production" || !secret || !proof || !address || !isIP(address)) return;
  const received = Buffer.from(proof);
  const expected = Buffer.from(secret);
  return received.length === expected.length && timingSafeEqual(received, expected)
    ? address
    : undefined;
}

/** Use our Cloudflare zone's visitor IP or the address supplied by Vercel for direct traffic. */
export function clientAddress(headers: Headers) {
  if (process.env.VERCEL === "1") {
    const address =
      authenticatedCloudflareAddress(headers) ?? headers.get("x-vercel-forwarded-for");
    return address && isIP(address) ? address : "unknown";
  }
  const address = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return address && isIP(address) ? address : "unknown";
}
