import type { ErrorEvent, StackFrame } from "@sentry/nextjs";

import { beforeSend } from "@/lib/observability/privacy";

/**
 * Sentry for the service worker. The Sentry SDKs do not support service workers, so
 * the worker sends one envelope per unexpected error itself, through the same
 * outbound allowlist as the pages (`beforeSend`: message redacted, frames cleaned).
 */

/** At most this many reports per worker lifetime, so a failure loop cannot flood. */
const MAX_REPORTS = 5;
let sent = 0;

export type WorkerReporterConfig = { dsn: string; release: string; environment: string };

export function envelopeEndpoint(dsn: string): string | null {
  try {
    const url = new URL(dsn);
    const project = url.pathname.replace(/^\/|\/$/g, "");
    if (url.protocol !== "https:" || !url.username || !/^\d+$/.test(project)) return null;
    return `https://${url.host}/api/${project}/envelope/?sentry_key=${url.username}&sentry_version=7`;
  } catch {
    return null;
  }
}

/** V8 (`at fn (url:1:2)`) and WebKit (`fn@url:1:2`) stack lines, innermost last. */
export function parseStack(stack: string | undefined): StackFrame[] {
  const frames: StackFrame[] = [];
  for (const line of (stack ?? "").split("\n").slice(0, 50)) {
    const match =
      /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/.exec(line) ??
      /^(?:(.*?)@)?(.+?):(\d+):(\d+)$/.exec(line.trim());
    if (!match?.[2]) continue;
    frames.push({
      ...(match[1] ? { function: match[1] } : {}),
      filename: match[2],
      lineno: Number(match[3]),
      colno: Number(match[4]),
      in_app: true,
    });
  }
  return frames.reverse();
}

export function buildWorkerEvent(
  error: unknown,
  config: Pick<WorkerReporterConfig, "release" | "environment">,
  eventId: string,
): ErrorEvent | null {
  const exception = error instanceof Error ? error : new Error(String(error));
  const event: ErrorEvent = {
    type: undefined,
    event_id: eventId,
    timestamp: Date.now() / 1000,
    platform: "javascript",
    release: config.release,
    environment: config.environment,
    level: "error",
    exception: {
      values: [
        {
          type: exception.name,
          value: exception.message,
          stacktrace: { frames: parseStack(exception.stack) },
          mechanism: { type: "generic", handled: false },
        },
      ],
    },
    tags: { route: "unknown" },
  };
  return beforeSend(event, { originalException: error });
}

export function createWorkerReporter(config: WorkerReporterConfig) {
  const endpoint = envelopeEndpoint(config.dsn);
  return function reportWorkerError(error: unknown): Promise<void> {
    if (!endpoint || sent >= MAX_REPORTS) return Promise.resolve();
    const eventId = crypto.randomUUID().replaceAll("-", "");
    const event = buildWorkerEvent(error, config, eventId);
    if (!event) return Promise.resolve();
    sent += 1;
    const body = [
      JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString() }),
      JSON.stringify({ type: "event" }),
      JSON.stringify(event),
    ].join("\n");
    // text/plain keeps the request simple (no CORS preflight), like the browser SDK.
    return fetch(endpoint, {
      method: "POST",
      body,
      headers: { "content-type": "text/plain" },
    }).then(
      () => undefined,
      () => undefined,
    );
  };
}
