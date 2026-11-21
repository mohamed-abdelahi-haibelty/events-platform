import type { ErrorEvent, EventHint, StackFrame } from "@sentry/nextjs";

import { ERROR_CODES } from "../errors/codes";
import { routeContext } from "./route";
import { scanSyncBreadcrumb } from "./scan-breadcrumb";

export const REDACTED_MESSAGE = "[redacted]";
const EXPECTED_CODES = new Set<string>(ERROR_CODES.filter((code) => code !== "UNEXPECTED"));
const ERROR_TYPES = new Set([
  "Error",
  "TypeError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "URIError",
  "EvalError",
  "AggregateError",
]);
const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

export function isExpectedError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  return (
    ("code" in error && typeof error.code === "string" && EXPECTED_CODES.has(error.code)) ||
    ("digest" in error &&
      typeof error.digest === "string" &&
      /^NEXT_(REDIRECT|HTTP_ERROR_FALLBACK|NOT_FOUND)/.test(error.digest))
  );
}

/** Only generated script locations are useful to symbolication. Never preserve URL data. */
function scriptLocation(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const clean = value.split(/[?#]/)[0];
  if (!clean || /(?:extension:|@|%|\s)/i.test(clean)) return undefined;
  return /\.(?:[cm]?js|tsx?)(?::\d+)?$/.test(clean) ? clean : undefined;
}

function cleanFrame(frame: StackFrame): StackFrame {
  const filename = scriptLocation(frame.filename);
  const absPath = scriptLocation(frame.abs_path);
  return {
    ...(filename ? { filename } : {}),
    ...(absPath ? { abs_path: absPath } : {}),
    ...(frame.function && /^[\w.$<> /-]{1,120}$/.test(frame.function)
      ? { function: frame.function }
      : {}),
    ...(frame.lineno !== undefined ? { lineno: frame.lineno } : {}),
    ...(frame.colno !== undefined ? { colno: frame.colno } : {}),
    ...(frame.in_app !== undefined ? { in_app: frame.in_app } : {}),
  };
}

/**
 * Construct an outbound allowlist instead of trying to recognise every possible name,
 * phone, token or request body. Free-text error messages are entirely redacted; source
 * frames, release and bounded operational tags provide the debugging context.
 */
export function beforeSend(event: ErrorEvent, hint: EventHint): ErrorEvent | null {
  if (isExpectedError(hint.originalException)) return null;
  const exceptions = event.exception?.values;
  if (
    exceptions?.some(
      (exception) =>
        EXPECTED_CODES.has(exception.value ?? "") ||
        exception.stacktrace?.frames?.some((frame) =>
          /(?:chrome|moz|safari)-extension:/.test(frame.filename ?? ""),
        ),
    )
  )
    return null;

  const tags: Record<string, string> = {};
  const originalTags = event.tags ?? {};
  const route = routeContext(
    typeof originalTags.route === "string"
      ? originalTags.route
      : (event.request?.url ??
          (globalThis as { window?: { location: { pathname: string } } }).window?.location
            .pathname ??
          ""),
  );
  tags.route = route.route;
  if (route.locale) tags.locale = route.locale;
  if (["fr", "ar", "en"].includes(String(originalTags.locale)))
    tags.locale = String(originalTags.locale);
  if (["anonymous", "user", "admin"].includes(String(originalTags.role)))
    tags.role = String(originalTags.role);
  if (["segment", "global", "action", "route"].includes(String(originalTags.boundary)))
    tags.boundary = String(originalTags.boundary);
  if (
    typeof originalTags.action === "string" &&
    /^[a-z][a-zA-Z0-9]*(?:\.[a-zA-Z][a-zA-Z0-9]*)*$/.test(originalTags.action) &&
    originalTags.action.length <= 100
  )
    tags.action = originalTags.action;
  const userId = event.user?.id;
  const breadcrumbs = (event.breadcrumbs ?? [])
    .flatMap((crumb) => scanSyncBreadcrumb(crumb) ?? [])
    .slice(-5);
  return {
    type: undefined,
    ...(event.event_id ? { event_id: event.event_id } : {}),
    ...(event.timestamp !== undefined ? { timestamp: event.timestamp } : {}),
    ...(event.release && /^[\da-f]{40}$/.test(event.release) ? { release: event.release } : {}),
    ...(["preview", "production"].includes(event.environment ?? "")
      ? { environment: event.environment }
      : {}),
    ...(event.platform ? { platform: event.platform } : {}),
    level: "error",
    ...(event.message ? { message: REDACTED_MESSAGE } : {}),
    ...(exceptions
      ? {
          exception: {
            values: exceptions.map((exception) => ({
              type: ERROR_TYPES.has(exception.type ?? "") ? (exception.type ?? "Error") : "Error",
              value: REDACTED_MESSAGE,
              ...(exception.stacktrace?.frames
                ? { stacktrace: { frames: exception.stacktrace.frames.map(cleanFrame) } }
                : {}),
              ...(exception.mechanism
                ? { mechanism: { type: "generic", handled: exception.mechanism.handled ?? true } }
                : {}),
            })),
          },
        }
      : {}),
    ...(typeof userId === "string" && UUID.test(userId) ? { user: { id: userId } } : {}),
    ...(event.debug_meta?.images
      ? {
          debug_meta: {
            images: event.debug_meta.images
              .filter((image) => image.type === "sourcemap")
              .flatMap((image) => {
                const codeFile = scriptLocation(image.code_file);
                return codeFile && image.debug_id && UUID.test(image.debug_id)
                  ? [{ type: "sourcemap" as const, debug_id: image.debug_id, code_file: codeFile }]
                  : [];
              }),
          },
        }
      : {}),
    ...(breadcrumbs.length ? { breadcrumbs } : {}),
    tags,
  };
}
