import { appendFile, mkdir, writeFile } from "node:fs/promises";

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";

import { withMigrationLock } from "../src/db/migration-lock";
import { readMigrationHistory, restoreMigrationHistory } from "../src/db/preview-history";
import { waitForSchemaClone } from "./neon-operations";
import { ProviderCommandError, providerCommand } from "./provider-command";

const settingsSchema = z.object({
  NEON_PROJECT_ID: z.string().min(1),
  VERCEL_PROJECT_ID: z.string().startsWith("prj_"),
  VERCEL_ORG_ID: z.string().startsWith("team_"),
  PR_BRANCH: z.string().min(1).max(200),
});
const branchesSchema = z.array(
  z.object({ id: z.string(), name: z.string(), init_source: z.string() }),
);

let stage = "validating settings";

async function main() {
  const parsed = settingsSchema.safeParse(process.env);
  if (!parsed.success) throw new Error("Preview provider settings are missing.");
  if (
    process.env.GITHUB_ACTIONS === "true" &&
    (!process.env.VERCEL_TOKEN || !process.env.NEON_API_KEY)
  ) {
    throw new Error("Both provider credentials must be configured before provisioning.");
  }
  const settings = parsed.data;
  await mkdir(".vercel", { recursive: true });
  await writeFile(
    ".vercel/project.json",
    JSON.stringify({
      projectId: settings.VERCEL_PROJECT_ID,
      orgId: settings.VERCEL_ORG_ID,
    }),
  );
  const name = `preview/${settings.PR_BRANCH}`;
  const neon = (args: string[]) =>
    providerCommand("neonctl", [
      ...args,
      "--project-id",
      settings.NEON_PROJECT_ID,
      "--output",
      "json",
    ]);
  const connection = (branch: string, pooled = false) =>
    providerCommand("neonctl", [
      "connection-string",
      branch,
      "--project-id",
      settings.NEON_PROJECT_ID,
      "--ssl",
      "verify-full",
      "--role-name",
      pooled ? "app_preview" : "neondb_owner",
      ...(pooled ? ["--pooled"] : []),
    ]);
  stage = "listing Neon branches";
  const branches = branchesSchema.parse(JSON.parse(await neon(["branches", "list"])));
  let branch = branches.find((item) => item.name === name);
  if (process.argv[2] === "cleanup") {
    if (branch) await neon(["branches", "delete", branch.id]);
    const variables = z
      .object({ envs: z.array(z.object({ key: z.string(), gitBranch: z.string().nullish() })) })
      .parse(
        JSON.parse(
          await providerCommand("vercel", ["env", "list", "preview", settings.PR_BRANCH, "--json"]),
        ),
      );
    for (const key of ["DATABASE_URL", "DATABASE_URL_UNPOOLED"]) {
      if (
        variables.envs.some((item) => item.key === key && item.gitBranch === settings.PR_BRANCH)
      ) {
        await providerCommand("vercel", [
          "env",
          "remove",
          key,
          "preview",
          settings.PR_BRANCH,
          "--yes",
        ]);
      }
    }
    console.info(`Removed preview database and scoped URLs for ${settings.PR_BRANCH}.`);
    return;
  }
  if (process.argv[2] !== "deploy") throw new Error("Expected deploy or cleanup.");
  const commit = z
    .string()
    .regex(/^[a-f0-9]{40}$/)
    .parse(process.env.SOURCE_SHA);
  if (!branch) {
    const source = new Pool({
      connectionString: await connection("production"),
      max: 1,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 60_000,
    });
    try {
      await withMigrationLock(source, async (db) => {
        const history = await db.transaction((tx) => readMigrationHistory(tx), {
          accessMode: "read only",
        });
        stage = "creating schema-only Neon branch";
        await neon([
          "branches",
          "create",
          "--name",
          name,
          "--parent",
          "production",
          "--schema-only",
          "--cu",
          "0.25",
          "--expires-at",
          new Date(Date.now() + 7 * 86_400_000).toISOString(),
          "--no-secrets",
        ]);
        try {
          stage = "waiting for the Neon schema copy";
          const created = branchesSchema
            .parse(JSON.parse(await neon(["branches", "list"])))
            .find((item) => item.name === name);
          if (!created) throw new Error("The new preview branch is missing.");
          await waitForSchemaClone(neon, created.id);
          // Role passwords are inherited by cloning; rotate only this disposable
          // branch's owner so its migration credential cannot target production.
          stage = "resetting preview owner credentials";
          await neon(["roles", "reset-password", "neondb_owner", "--branch", name]);
          stage = "creating preview runtime role";
          await neon(["roles", "create", "--branch", name, "--name", "app_preview"]);
          stage = "restoring preview migration metadata";
          const target = new Pool({
            connectionString: await connection(name),
            max: 1,
            connectionTimeoutMillis: 10_000,
            statement_timeout: 10_000,
          });
          try {
            await drizzle(target).transaction((tx) => restoreMigrationHistory(tx, history));
          } finally {
            await target.end();
          }
        } catch (error: unknown) {
          // An uninitialised clone must not survive for a later run to reuse.
          await neon(["branches", "delete", name]);
          if (error instanceof ProviderCommandError) throw error;
          const cause = error instanceof Error ? error.cause : undefined;
          const code = z.object({ code: z.string().regex(/^[A-Z0-9]{5}$/) }).safeParse(cause);
          if (code.success) console.error(`Preview metadata SQLSTATE: ${code.data.code}`);
          throw new Error("Could not initialise preview migration metadata.");
        }
      });
    } finally {
      await source.end();
    }
    branch = branchesSchema
      .parse(JSON.parse(await neon(["branches", "list"])))
      .find((item) => item.name === name);
  }
  if (branch?.init_source !== "parent-schema")
    throw new Error("Preview must be a schema-only branch.");
  stage = "setting preview expiry and scoped environment";
  const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
  await neon(["branches", "set-expiration", name, "--expires-at", expiresAt]);
  for (const [key, value] of [
    ["DATABASE_URL", await connection(name, true)],
    ["DATABASE_URL_UNPOOLED", await connection(name)],
  ]) {
    if (!key || !value) throw new Error("Missing preview URL.");
    await providerCommand(
      "vercel",
      ["env", "add", key, "preview", "--git-branch", settings.PR_BRANCH, "--force", "--yes"],
      value,
    );
  }
  stage = "building and deploying preview";
  const url = await providerCommand("vercel", [
    "deploy",
    "--target",
    "preview",
    "--yes",
    "--meta",
    `githubCommitRef=${settings.PR_BRANCH}`,
    "--meta",
    `githubCommitSha=${commit}`,
    "--build-env",
    `VERCEL_GIT_COMMIT_SHA=${commit}`,
  ]);
  const deploymentUrl = z.url({ protocol: /^https$/, hostname: /\.vercel\.app$/ }).parse(url);
  if (process.env.GITHUB_OUTPUT)
    await appendFile(process.env.GITHUB_OUTPUT, `deployment_url=${deploymentUrl}\n`);
  if (process.env.GITHUB_STEP_SUMMARY)
    await appendFile(
      process.env.GITHUB_STEP_SUMMARY,
      `Preview: ${deploymentUrl}\n\nDatabase: ${name}\n`,
    );
  console.info(`Preview ready: ${deploymentUrl}`);
}

main().catch((error: unknown) => {
  console.error(
    `Preview operation failed while ${stage}. Check provider access, branch limits and build status.`,
  );
  if (error instanceof ProviderCommandError) console.error(error.message);
  process.exitCode = 1;
});
