import { gzipSync } from "node:zlib";

import { z } from "zod";

import { routing } from "../src/lib/i18n/routing";

// These routes share the public 220 KiB limit. Keep the measured reference separate
// so a future change can also be rejected on relative growth.
const PUBLIC_JS_LIMIT = 220 * 1024;
const publicTargets = [
  { path: "/", baseline: 213_299 },
  { path: "/events", baseline: 217_831 },
  { path: "/events/[slug]", baseline: 215_151 },
  { path: "/events/city/[slug]", slug: "nouakchott", baseline: 213_091 },
  { path: "/events/domain/[slug]", slug: "sante", baseline: 213_091 },
  { path: "/events/type/[slug]", slug: "forum", baseline: 213_091 },
  { path: "/events/this-month", baseline: 213_091 },
  { path: "/install", baseline: 254_700 },
] as const;

export function performanceBaseUrl() {
  return new URL(z.url({ protocol: /^https?$/ }).parse(process.env.BASE_URL));
}

export async function getPublicTargets(base: URL) {
  const sitemap = await fetch(new URL("/sitemap.xml", base));
  if (!sitemap.ok) throw new Error("Sitemap unavailable for performance checks.");
  const event = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => match[1])
    .find((url) => url && /\/fr\/evenements\/[^/]+$/.test(url) && !url.endsWith("/ce-mois"));
  if (!event) throw new Error("The performance build needs a published event.");
  const slug = new URL(event).pathname.split("/").pop() ?? "";

  return publicTargets.flatMap((target) =>
    (["fr", "ar"] as const).map((locale) => {
      const localized = routing.pathnames[target.path];
      const path = typeof localized === "string" ? localized : localized[locale];
      const href =
        path === "/" ? "" : path.replace("[slug]", "slug" in target ? target.slug : slug);
      return { url: new URL(`/${locale}${href}`, base), baseline: target.baseline };
    }),
  );
}

export async function checkInitialScripts(targets: Awaited<ReturnType<typeof getPublicTargets>>) {
  const scriptBytes = new Map<string, Promise<number>>();
  const errors: string[] = [];
  for (const { url, baseline } of targets) {
    const response = await fetch(url, { redirect: "error" });
    if (!response.ok) throw new Error(`Performance target unavailable: ${url.pathname}`);
    const html = await response.text();
    const scripts = new Set(
      [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/g)].map((match) =>
        new URL(match[1] ?? "", url).toString(),
      ),
    );
    if (!scripts.size) throw new Error(`No initial scripts found: ${url.pathname}`);
    const sizes = await Promise.all(
      [...scripts].map((src) => {
        let bytes = scriptBytes.get(src);
        if (!bytes) {
          bytes = fetch(src).then(async (asset) => {
            if (!asset.ok) throw new Error(`Initial script unavailable: ${new URL(src).pathname}`);
            return gzipSync(Buffer.from(await asset.arrayBuffer())).length;
          });
          scriptBytes.set(src, bytes);
        }
        return bytes;
      }),
    );
    const total = sizes.reduce((sum, bytes) => sum + bytes, 0);
    const limit = Math.min(PUBLIC_JS_LIMIT, Math.floor(baseline * 1.1));
    console.info(`Initial JavaScript: ${url.pathname} ${total} gzip bytes (limit ${limit})`);
    if (total > limit) errors.push(`${url.pathname}: ${total} > ${limit} gzip bytes`);
  }
  if (errors.length) throw new Error(`Initial JavaScript budget exceeded:\n${errors.join("\n")}`);
}
