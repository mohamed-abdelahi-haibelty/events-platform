import { EMAIL } from "../config";

/** `retryable`: outage, timeout, rate limit. `permanent`: the provider refused the email. */
export type FailureKind = "retryable" | "permanent";

export type NextAttempt = { status: "queued"; sendAfter: Date } | { status: "failed" };

/**
 * What happens to a queued email after its attempt number `attempts` (1-based) failed:
 * another attempt later, with a growing delay, or a permanent failure.
 */
export function nextAttempt(attempts: number, kind: FailureKind, now: Date): NextAttempt {
  const delaySeconds = EMAIL.retryDelaysSeconds[attempts - 1];
  if (kind === "permanent" || attempts >= EMAIL.maxAttempts || delaySeconds === undefined) {
    return { status: "failed" };
  }
  return { status: "queued", sendAfter: new Date(now.getTime() + delaySeconds * 1000) };
}
