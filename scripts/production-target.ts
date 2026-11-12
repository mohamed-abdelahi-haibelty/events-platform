import { z } from "zod";

/** Resolve serving traffic, even if a newer build was cancelled or failed. */
export async function getRollbackTarget(
  appUrl: string,
  projectId: string,
  orgId: string,
  token: string,
) {
  const url = new URL(`https://api.vercel.com/v4/aliases/${new URL(appUrl).hostname}`);
  url.searchParams.set("teamId", orgId);
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error("Could not resolve the serving production deployment.");
  return z
    .object({ projectId: z.literal(projectId), deploymentId: z.string().startsWith("dpl_") })
    .parse(await response.json()).deploymentId;
}
