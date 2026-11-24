import { readFile } from "node:fs/promises";

import { z } from "zod";

import { LOCALES } from "../src/lib/config";

const publicPages = [
  "/",
  "/about",
  "/contact",
  "/events",
  "/events/this-month",
  "/install",
  "/offline",
  "/privacy",
  "/sponsors",
  "/terms",
] as const;
const publicTemplates = [
  "/events/[slug]",
  "/events/city/[slug]",
  "/events/domain/[slug]",
  "/events/type/[slug]",
  "/organizers/[slug]",
] as const;
const entry = z.object({
  renderingMode: z.string().optional(),
  initialRevalidateSeconds: z.union([z.number(), z.literal(false)]).optional(),
  experimentalPPR: z.boolean().optional(),
  fallback: z.union([z.string(), z.boolean(), z.null()]).optional(),
  response: z.string().optional(),
});
const manifestSchema = z.object({
  routes: z.record(z.string(), entry),
  dynamicRoutes: z.record(z.string(), entry),
});

async function main() {
  const path = process.argv[2] ?? ".next/prerender-manifest.json";
  const manifest = manifestSchema.parse(JSON.parse(await readFile(path, "utf8")));
  const errors: string[] = [];
  const empty: string[] = [];
  for (const locale of LOCALES) {
    for (const page of publicPages) {
      const route = `/${locale}${page === "/" ? "" : page}`;
      const prerender = manifest.routes[route];
      if (
        !prerender ||
        prerender.initialRevalidateSeconds === undefined ||
        (prerender.renderingMode !== undefined &&
          !["STATIC", "PARTIALLY_STATIC"].includes(prerender.renderingMode))
      ) {
        errors.push(`${route} is missing a prerender entry`);
      }
      if (prerender?.response === "empty") empty.push(route);
    }
    for (const page of publicTemplates) {
      const route = `/${locale}${page}`;
      const prerender = manifest.dynamicRoutes[route];
      if (
        prerender?.renderingMode !== "PARTIALLY_STATIC" ||
        !prerender.experimentalPPR ||
        typeof prerender.fallback !== "string"
      ) {
        errors.push(`${route} is missing a partially prerendered fallback`);
      }
      if (prerender?.response === "empty") empty.push(route);
    }
  }
  if (errors.length) throw new Error(errors.join("\n"));
  console.info(
    `Verified prerender entries for ${LOCALES.length * (publicPages.length + publicTemplates.length)} public routes and templates.`,
  );
  if (empty.length)
    console.info(`Request-time rendering after an empty prerender: ${empty.join(", ")}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Public prerender verification failed.");
  process.exitCode = 1;
});
