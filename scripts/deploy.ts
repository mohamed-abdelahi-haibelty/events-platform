import { appendFile, mkdir, writeFile } from "node:fs/promises";

import { z } from "zod";

import { providerCommand } from "./provider-command";
import { getRollbackTarget } from "./production-target";

async function main() {
  const env = z
    .object({
      VERCEL_PROJECT_ID: z.string().startsWith("prj_"),
      VERCEL_ORG_ID: z.string().startsWith("team_"),
      VERCEL_TOKEN: z.string().min(1),
      GITHUB_OUTPUT: z.string().min(1),
      GITHUB_STEP_SUMMARY: z.string().min(1),
      GITHUB_EVENT_NAME: z.literal("push"),
      GITHUB_REF: z.literal("refs/heads/main"),
      GITHUB_SHA: z.string().regex(/^[a-f0-9]{40}$/),
      PRODUCTION_URL: z.url({ protocol: /^https$/ }),
    })
    .safeParse(process.env);
  if (!env.success)
    throw new Error("Production deployment requires the main push and CI settings.");
  const settings = env.data;
  await mkdir(".vercel", { recursive: true });
  await writeFile(
    ".vercel/project.json",
    JSON.stringify({ projectId: settings.VERCEL_PROJECT_ID, orgId: settings.VERCEL_ORG_ID }),
  );
  const previous = await getRollbackTarget(
    settings.PRODUCTION_URL,
    settings.VERCEL_PROJECT_ID,
    settings.VERCEL_ORG_ID,
    settings.VERCEL_TOKEN,
  );
  await appendFile(settings.GITHUB_OUTPUT, `previous_deployment=${previous ?? ""}\n`);
  const url = await providerCommand("vercel", [
    "deploy",
    "--prod",
    "--yes",
    "--meta",
    `githubCommitSha=${settings.GITHUB_SHA}`,
    "--meta",
    "githubCommitRef=main",
    "--build-env",
    `VERCEL_GIT_COMMIT_SHA=${settings.GITHUB_SHA}`,
  ]);
  const deploymentUrl = z.url({ protocol: /^https$/, hostname: /\.vercel\.app$/ }).parse(url);
  await appendFile(settings.GITHUB_OUTPUT, `deployment_url=${deploymentUrl}\n`);
  await appendFile(
    settings.GITHUB_STEP_SUMMARY,
    `Production: ${settings.PRODUCTION_URL}\n\nBuild: ${deploymentUrl}\n`,
  );
}

main().catch(() => {
  console.error(
    "Production deployment failed. Check CI configuration and the Vercel build dashboard.",
  );
  process.exitCode = 1;
});
