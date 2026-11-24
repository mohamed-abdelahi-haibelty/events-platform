import "server-only";

import webpush, { WebPushError } from "web-push";

import { PUSH } from "../config";
import { serverEnv } from "../env";
import type { FailureKind } from "../email/retry";
import { isPushProviderEndpoint } from "./endpoint";

export type PushTarget = { endpoint: string; p256dh: string; auth: string };

/**
 * `gone`: the push service no longer knows the subscription (404/410), so it is revoked.
 * `failed`: retried with the outbox backoff when `retryable`.
 */
export type PushSendResult =
  { status: "sent" } | { status: "gone" } | { status: "failed"; kind: FailureKind; reason: string };

export type PushTransport = (target: PushTarget, payload: string) => Promise<PushSendResult>;

export type VapidKeys = { publicKey: string; privateKey: string; subject: string };

/** The environment's key pair, or null: web push is then off (nothing is offered). */
export function vapidKeys(): VapidKeys | null {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = serverEnv;
  return VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT
    ? { publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY, subject: VAPID_SUBJECT }
    : null;
}

/** Maps a push service answer to a result; reasons are short codes, never content. */
export function classifyPushError(error: unknown): PushSendResult {
  if (error instanceof WebPushError) {
    const status = error.statusCode;
    if (status === 404 || status === 410) return { status: "gone" };
    const retryable = status === 429 || status >= 500;
    return {
      status: "failed",
      kind: retryable ? "retryable" : "permanent",
      reason: `http_${status}`,
    };
  }
  return { status: "failed", kind: "retryable", reason: "timeout" };
}

/** Sends through the browser's push service (`web-push`), with a timeout and a 12 h TTL. */
export function webPushTransport(keys: VapidKeys): PushTransport {
  return async (target, payload) => {
    if (!isPushProviderEndpoint(target.endpoint)) return { status: "gone" };
    try {
      await webpush.sendNotification(
        { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
        payload,
        {
          TTL: PUSH.ttlSeconds,
          timeout: PUSH.providerTimeoutMs,
          urgency: "normal",
          vapidDetails: keys,
        },
      );
      return { status: "sent" };
    } catch (error) {
      return classifyPushError(error);
    }
  };
}

/**
 * The transport for this environment: the browser's push service, or the test capture
 * in E2E test mode. Null without VAPID keys (push is off).
 */
export async function defaultPushTransport(): Promise<PushTransport | null> {
  const keys = vapidKeys();
  if (!keys) return null;
  if (serverEnv.E2E_TEST_MODE === true)
    return (await import("./test-capture")).capturePushTransport;
  return webPushTransport(keys);
}
