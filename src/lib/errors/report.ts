import { logger } from "../logger";
import { AppError } from "./app-error";

/** What is known about an unexpected error. Ids and names only, never input values. */
export type ErrorContext = {
  /** Server Action name, for errors caught by the action wrapper. */
  action?: string;
  userId?: string | null;
  /** Names of the fields the action received; their values are never reported. */
  inputKeys?: readonly string[];
  requestId?: string;
  /** Where the error was caught: `segment` or `global` error boundary, `action`, `route`. */
  boundary?: "segment" | "global" | "action" | "route";
  route?: string;
  locale?: "fr" | "ar" | "en";
  role?: "anonymous" | "user" | "admin";
};

type Reporter = (error: unknown, context: ErrorContext) => void;
type ReportingState = {
  reporter?: Reporter;
  pending: { error: unknown; context: ErrorContext }[];
  reported: WeakSet<object>;
  /** Called when an error is queued because no SDK is installed yet. */
  onQueued?: () => void;
};
// Instrumentation and route/action bundles can instantiate this module separately.
// Only the adapter and bounded delivery buffer are shared; captures scope their user.
const runtime = globalThis as typeof globalThis & {
  __eventsPlatformErrorReporting?: ReportingState;
};
const state = (runtime.__eventsPlatformErrorReporting ??= { pending: [], reported: new WeakSet() });
const MAX_PENDING_ERRORS = 20;

/** Installed by the runtime SDK; keeps that dependency out of the initial browser bundle. */
export function setErrorReporter(next: Reporter): void {
  state.reporter = next;
  for (const { error, context } of state.pending.splice(0)) deliver(error, context);
}

function deliver(error: unknown, context: ErrorContext): void {
  try {
    state.reporter?.(error, context);
  } catch {
    // Monitoring must never prevent recovery or mask the original failure.
    logger.warn("error_reporting_unavailable");
  }
}

/**
 * Lets the browser loader fetch the SDK only once there is something to send: pages
 * without errors never download it, and queued errors are delivered after it loads.
 */
export function onErrorQueued(listener: () => void): void {
  state.onQueued = listener;
}

export function hasQueuedErrors(): boolean {
  return state.pending.length > 0;
}

/** Report each error object once, including React Strict Mode effect re-runs. */
export function reportError(error: unknown, context: ErrorContext = {}): void {
  if (error instanceof AppError) return;
  if (typeof error === "object" && error !== null) {
    if (state.reported.has(error)) return;
    state.reported.add(error);
    // Next has already captured server render failures in onRequestError. The client
    // boundary receives only a digest; a second report cannot add a useful stack.
    if (typeof window !== "undefined" && "digest" in error && error.digest) return;
  }
  logger.error("unexpected_error", {
    // Raw URLs and custom error names can contain personal data, just like messages.
    action: context.action,
    userId: context.userId,
    inputKeys: context.inputKeys,
    requestId: context.requestId,
    boundary: context.boundary,
    locale: context.locale,
    role: context.role,
  });
  if (state.reporter) deliver(error, context);
  else if (state.pending.length < MAX_PENDING_ERRORS) {
    state.pending.push({ error, context });
    state.onQueued?.();
  }
}
