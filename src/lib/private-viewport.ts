import type { Viewport } from "next";
import { headers } from "next/headers";

import { PWA } from "./config";

/** A request-time viewport prevents a shared HTML shell from dropping the CSP nonce. */
export async function generatePrivateViewport(): Promise<Viewport> {
  await headers();
  return { themeColor: PWA.themeColor };
}
