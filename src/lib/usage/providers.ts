import "server-only";

import { and, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";

import type { Database } from "@/db";
import { emailDailyUsage } from "@/db/schema/email";

import { getUsage } from "../cloudinary/admin";
import { serverCredentials } from "../cloudinary/server";
import { publicEnv, serverEnv } from "../env";
import { logger } from "../logger";
import { budgetPlan, usageDay } from "../email/usage";
import { FREE_LIMITS, type UsageMetric, type UsageReading } from "./thresholds";

const TIMEOUT_MS = 10_000;

function unavailable(...metrics: UsageMetric[]): UsageReading[] {
  return metrics.map((metric) => ({ metric, used: null, limit: FREE_LIMITS[metric] }));
}

/** Runs one collector; a failure leaves its metrics unavailable and never stops the report. */
async function collect(
  provider: string,
  metrics: UsageMetric[],
  read: () => Promise<UsageReading[]>,
): Promise<UsageReading[]> {
  try {
    return await read();
  } catch (error) {
    // Only the error class: provider messages can echo request details.
    logger.warn("usage.collect_failed", {
      provider,
      error: error instanceof Error ? error.name : "unknown",
    });
    return unavailable(...metrics);
  }
}

async function getJson(url: string, token: string, body?: unknown): Promise<unknown> {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function monthStart(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Neon: CU-hours this billing period, and the summed logical size of all branches. */
function neon(): Promise<UsageReading[]> {
  const { NEON_API_KEY: key, NEON_PROJECT_ID: project } = serverEnv;
  const metrics: UsageMetric[] = ["neonCompute", "neonStorage"];
  if (!key || !project) return Promise.resolve(unavailable(...metrics));
  return collect("neon", metrics, async () => {
    const base = `https://console.neon.tech/api/v2/projects/${project}`;
    const [projectBody, branchesBody] = await Promise.all([
      getJson(base, key),
      getJson(`${base}/branches`, key),
    ]);
    const { compute_time_seconds } = z
      .object({ project: z.object({ compute_time_seconds: z.number() }) })
      .parse(projectBody).project;
    const { branches } = z
      .object({ branches: z.array(z.object({ logical_size: z.number().optional() })) })
      .parse(branchesBody);
    const bytes = branches.reduce((sum, branch) => sum + (branch.logical_size ?? 0), 0);
    return [
      { metric: "neonCompute", used: compute_time_seconds / 3600, limit: FREE_LIMITS.neonCompute },
      { metric: "neonStorage", used: bytes / 1e9, limit: FREE_LIMITS.neonStorage },
    ];
  });
}

function cloudinary(): Promise<UsageReading[]> {
  return collect("cloudinary", ["cloudinaryCredits"], async () => {
    const { credits } = await getUsage(serverCredentials());
    return [{ metric: "cloudinaryCredits", used: credits.usage, limit: credits.limit }];
  });
}

/** Resend: the app's own send counter, which every delivery goes through. */
function resend(db: Database, now: Date): Promise<UsageReading[]> {
  return collect("resend", ["resendDaily", "resendMonthly"], async () => {
    const today = usageDay(now);
    const [row] = await db
      .select({
        month: sql<number>`coalesce(sum(${emailDailyUsage.sentCount}), 0)::int`,
        today: sql<number>`coalesce(sum(${emailDailyUsage.sentCount}) filter (where ${emailDailyUsage.day} = ${today}), 0)::int`,
      })
      .from(emailDailyUsage)
      .where(
        and(gte(emailDailyUsage.day, usageDay(monthStart(now))), lte(emailDailyUsage.day, today)),
      );
    return [
      { metric: "resendDaily", used: row?.today ?? 0, limit: budgetPlan().dailyLimit },
      { metric: "resendMonthly", used: row?.month ?? 0, limit: FREE_LIMITS.resendMonthly },
    ];
  });
}

/** Sentry: accepted errors across the organization since the start of the month. */
function sentry(now: Date): Promise<UsageReading[]> {
  const { SENTRY_MANAGEMENT_TOKEN: token, SENTRY_ORG: org } = serverEnv;
  if (!token || !org) return Promise.resolve(unavailable("sentryErrors"));
  return collect("sentry", ["sentryErrors"], async () => {
    const query = new URLSearchParams({
      field: "sum(quantity)",
      category: "error",
      outcome: "accepted",
      interval: "1d",
      start: monthStart(now).toISOString(),
      end: now.toISOString(),
    });
    const body = await getJson(
      `https://sentry.io/api/0/organizations/${encodeURIComponent(org)}/stats_v2/?${query}`,
      token,
    );
    const { groups } = z
      .object({ groups: z.array(z.object({ totals: z.object({ "sum(quantity)": z.number() }) })) })
      .parse(body);
    const used = groups.reduce((sum, group) => sum + group.totals["sum(quantity)"], 0);
    return [{ metric: "sentryErrors", used, limit: FREE_LIMITS.sentryErrors }];
  });
}

/** PostHog: events stored this month in the project. */
function posthog(): Promise<UsageReading[]> {
  const { POSTHOG_PERSONAL_API_KEY: token, POSTHOG_PROJECT_ID: project } = serverEnv;
  const host = publicEnv.NEXT_PUBLIC_POSTHOG_HOST;
  if (!token || !project || !host) return Promise.resolve(unavailable("posthogEvents"));
  return collect("posthog", ["posthogEvents"], async () => {
    // The ingestion host (eu.i.posthog.com) and the API host (eu.posthog.com) differ.
    const api = new URL(host).origin.replace(".i.posthog.com", ".posthog.com");
    const body = await getJson(`${api}/api/projects/${project}/query/`, token, {
      query: {
        kind: "HogQLQuery",
        query: "select count() from events where timestamp >= toStartOfMonth(now())",
      },
    });
    const { results } = z.object({ results: z.tuple([z.tuple([z.number()])]) }).parse(body);
    return [{ metric: "posthogEvents", used: results[0][0], limit: FREE_LIMITS.posthogEvents }];
  });
}

/** Every provider in parallel, bounded by the per-request timeout. */
export async function collectUsage(db: Database, now: Date): Promise<UsageReading[]> {
  const parts = await Promise.all([neon(), cloudinary(), resend(db, now), sentry(now), posthog()]);
  return parts.flat();
}
