import { z } from "zod";

/** One production deployment as `vercel ls --environment production --json` lists it. */
const deploymentSchema = z.object({
  id: z.string(),
  url: z.string(),
  state: z.string().nullish(),
  createdAt: z.number(),
  meta: z.object({ githubCommitSha: z.string().optional() }).nullish(),
});
export type Deployment = z.infer<typeof deploymentSchema>;

export function parseDeployments(json: string): Deployment[] {
  return z
    .object({ deployments: z.array(z.unknown()) })
    .parse(JSON.parse(json))
    .deployments.map((entry) => deploymentSchema.safeParse(entry))
    .flatMap((result) => (result.success ? [result.data] : []));
}

/**
 * Where a failed smoke test sends production back to. `vercel rollback` with no target
 * only prints the rollback status, so the target must be named.
 *
 * - `serving`: the deployment the production alias pointed to before the merge went live
 *   (read before waiting). It is the right target unless it already is the new commit.
 * - Otherwise the newest ready production deployment of another commit.
 */
export function chooseRollbackTarget({
  commit,
  serving,
  deployments,
}: {
  commit: string;
  serving: { id: string; commit: string | undefined } | null;
  deployments: readonly Deployment[];
}): string | null {
  if (serving && serving.commit && serving.commit !== commit) return serving.id;
  const previous = [...deployments]
    .filter(
      (deployment) =>
        deployment.state === "READY" &&
        deployment.meta?.githubCommitSha !== undefined &&
        deployment.meta.githubCommitSha !== commit,
    )
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  return previous?.id ?? null;
}
