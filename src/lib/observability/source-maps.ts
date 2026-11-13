import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";

import { SentryCli } from "@sentry/cli";

/** Use native Turbopack IDs and upload indexed maps without mutating the bundles. */
export async function uploadSourceMaps(options: {
  distDir: string;
  release: string;
  authToken: string;
  org: string;
  project: string;
}): Promise<void> {
  const cli = new SentryCli(null, {
    authToken: options.authToken,
    org: options.org,
    project: options.project,
    silent: true,
  });
  try {
    await cli.releases.new(options.release, { projects: [options.project] });
    await cli.releases.uploadSourceMaps(options.release, {
      include: [options.distDir],
      ignore: ["cache/**"],
      rewrite: true,
      validate: true,
    });
    await cli.releases.finalize(options.release);
    const staticDir = join(options.distDir, "static");
    const files = await readdir(staticDir, { recursive: true });
    await Promise.all(
      files.filter((file) => file.endsWith(".map")).map((file) => rm(join(staticDir, file))),
    );
  } catch {
    // CLI errors can contain credentials or provider payloads. Refuse deployment
    // without forwarding that output, and preserve artifacts for local diagnosis.
    throw new Error("Sentry source-map upload failed. Check build credentials and project access.");
  }
}
