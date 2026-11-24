import "server-only";

import { APP_NAME, EMAIL } from "../config";
import type { ServerEnv } from "../env";
import type { FailureKind } from "./retry";

/**
 * The single boundary to the email provider (Resend). Everything else in the app works
 * with `EmailMessage` and `SendResult`; no caller sees a provider error or exception.
 */

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Template name and payload: kept only by the test mailbox, never sent or logged. */
  template: string;
  payload: unknown;
  /** Same key → the provider sends once, even when a send is retried after a timeout. */
  idempotencyKey?: string;
  replyTo?: string;
};

/**
 * `reason` is a short, fixed-vocabulary code (`timeout`, `http_429_rate_limit_exceeded`):
 * safe to store in `last_error` and to log. It never contains an address or content.
 */
export type SendResult =
  { status: "sent" } | { status: "failed"; kind: FailureKind; reason: string };

export type Transport = (message: EmailMessage) => Promise<SendResult>;

type EmailEnv = Pick<ServerEnv, "APP_ENV" | "E2E_TEST_MODE" | "EMAIL_ALLOWLIST">;

/**
 * Development, tests and end-to-end runs capture email in the `test_mailbox` table;
 * preview and production send through Resend.
 */
export function selectTransportKind(env: EmailEnv): "resend" | "test-mailbox" {
  if (env.E2E_TEST_MODE === true) return "test-mailbox";
  return env.APP_ENV === "preview" || env.APP_ENV === "production" ? "resend" : "test-mailbox";
}

/** Preview never emails anyone outside `EMAIL_ALLOWLIST`; such sends are "suppressed". */
export function isRecipientAllowed(env: EmailEnv, to: string): boolean {
  if (env.APP_ENV !== "preview" || env.E2E_TEST_MODE === true) return true;
  const recipient = to.trim().toLowerCase();
  return (env.EMAIL_ALLOWLIST ?? []).some((entry) => entry.toLowerCase() === recipient);
}

const RESEND_ENDPOINT = "https://api.resend.com/emails";

/** Errors that mean "our configuration or the provider", not "this email": retry later. */
const RETRYABLE_ERROR_NAMES = new Set([
  "missing_api_key",
  "restricted_api_key",
  "suspended_api_key",
  "invalid_permission",
  "concurrent_idempotent_requests",
  "daily_quota_exceeded",
  "monthly_quota_exceeded",
  "rate_limit_exceeded",
]);

function classify(status: number, name: string | undefined): FailureKind {
  if (status === 401 || status === 408 || status === 429 || status >= 500) return "retryable";
  if (name !== undefined && RETRYABLE_ERROR_NAMES.has(name)) return "retryable";
  return "permanent";
}

async function errorName(response: Response): Promise<string | undefined> {
  try {
    const body: unknown = await response.json();
    const name = typeof body === "object" && body !== null && "name" in body ? body.name : null;
    // Only a known-shaped identifier is kept: provider messages may echo the recipient.
    return typeof name === "string" && /^[a-z_]{1,40}$/.test(name) ? name : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The sender as recipients see it: the product name (quoted, because of its dot) and the
 * address from `EMAIL_FROM`, which may be bare or already carry a display name.
 */
export function formatSender(configured: string): string {
  const address = /<([^>]+)>/.exec(configured)?.[1] ?? configured;
  return `"${APP_NAME}" <${address.trim()}>`;
}

type ResendOptions = {
  apiKey: string | undefined;
  from: string | undefined;
  timeoutMs?: number;
  fetch?: typeof fetch;
};

/** Sends through the Resend REST API with a timeout; never throws. */
export function createResendTransport({
  apiKey,
  from,
  timeoutMs = EMAIL.providerTimeoutMs,
  fetch: fetchImpl = fetch,
}: ResendOptions): Transport {
  return async (message) => {
    if (!apiKey || !from) return { status: "failed", kind: "retryable", reason: "not_configured" };
    let response: Response;
    try {
      response = await fetchImpl(RESEND_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          ...(message.idempotencyKey ? { "Idempotency-Key": message.idempotencyKey } : {}),
        },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
          ...(message.replyTo ? { reply_to: message.replyTo } : {}),
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const isTimeout = error instanceof DOMException && error.name === "TimeoutError";
      return { status: "failed", kind: "retryable", reason: isTimeout ? "timeout" : "network" };
    }
    if (response.ok) return { status: "sent" };
    const name = await errorName(response);
    return {
      status: "failed",
      kind: classify(response.status, name),
      reason: `http_${response.status}${name ? `_${name}` : ""}`,
    };
  };
}
