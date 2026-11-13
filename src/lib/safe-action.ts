import { randomUUID } from "node:crypto";

import { createTranslator, hasLocale } from "next-intl";
import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";

import { DEFAULT_LOCALE, DEFAULT_TIME_ZONE, LOCALES, type Locale } from "./config";
import { AppError } from "./errors/app-error";
import type { ErrorCode } from "./errors/codes";
import { reportError } from "./errors/report";
import type { ActionResult, Result } from "./errors/result";
import { fieldMessages } from "./errors/validation";
import { formats } from "./i18n/formats";
import { loadMessages } from "./i18n/messages";
import { logger, type Logger } from "./logger";

/** Who is acting, as established by the guard. */
export type Actor = { userId: string | null };

/** Refusals a guard may return. */
export type GuardFailure = "UNAUTHENTICATED" | "FORBIDDEN" | "ACCOUNT_SUSPENDED";

/**
 * The authorization step. It receives the parsed input (to check access to the event
 * or organizer it names) and either allows the actor or refuses. Guards come from
 * `src/lib/authz`.
 */
export type Guard<Input> = (
  input: Input,
) => Result<Actor, GuardFailure> | Promise<Result<Actor, GuardFailure>>;

/** For actions open to anyone, signed in or not. They must be rate limited. */
export const allowAnyone: Guard<unknown> = () => ({ ok: true, value: { userId: null } });

export type ActionContext = Actor & {
  locale: Locale;
  requestId: string;
  /** Logger bound to this call's request id, action name and user id. */
  log: Logger;
};

type ActionDefinition<Schema extends z.ZodType, Output> = {
  /** `domain.verb`, used in logs and error reports (`registrations.register`). */
  name: string;
  schema: Schema;
  guard: Guard<z.infer<Schema>>;
  /** Business work. Returns expected failures as results; throws only for bugs and outages. */
  handler: (input: z.infer<Schema>, context: ActionContext) => Promise<Result<Output>>;
};

/**
 * A Server Action built by `createSafeAction`. The client passes its locale, because
 * Server Actions have no locale route parameter. Input is untrusted: it is parsed.
 */
export type SafeAction<Output> = (input: unknown, locale: unknown) => Promise<ActionResult<Output>>;

async function translatorFor(locale: Locale) {
  const messages = await loadMessages(locale);
  return createTranslator({ locale, messages, formats, timeZone: DEFAULT_TIME_ZONE });
}

async function failure(code: ErrorCode, locale: Locale): Promise<ActionResult<never>> {
  const t = await translatorFor(locale);
  return { ok: false, error: { code, message: t(`errors.${code}`) } };
}

async function validationFailure(error: z.ZodError, locale: Locale): Promise<ActionResult<never>> {
  const t = await translatorFor(locale);
  // A computed key's argument type is every key's arguments at once; each validation
  // message takes only its own (`min` or `max`), and the catalogue test checks the keys.
  const translateValidation = t as unknown as (
    key: string,
    values?: Record<string, number>,
  ) => string;
  const fields = Object.fromEntries(
    Object.entries(fieldMessages(error)).map(([field, { key, values }]) => [
      field,
      translateValidation(`validation.${key}`, values),
    ]),
  );
  return {
    ok: false,
    error: { code: "VALIDATION_FAILED", message: t("errors.VALIDATION_FAILED"), fields },
  };
}

function keysOf(input: unknown): string[] {
  return typeof input === "object" && input !== null && !Array.isArray(input)
    ? Object.keys(input)
    : [];
}

/**
 * The one way to build a Server Action: parse → authorize → handle → typed result.
 *
 * - Invalid input: `VALIDATION_FAILED` with a translated message per field.
 * - Guard refusal: its code (`UNAUTHENTICATED`, `FORBIDDEN`…); the handler never runs.
 * - Expected failure (returned, or thrown as `AppError`): its code, translated, not reported.
 * - Anything else thrown: reported with the action name, user id and input keys (never
 *   values), answered as `UNEXPECTED`. No stack, SQL or provider message is returned.
 * - Framework control flow (`redirect`, `notFound`) is rethrown untouched.
 */
export function createSafeAction<Schema extends z.ZodType, Output>(
  definition: ActionDefinition<Schema, Output>,
): SafeAction<Output> {
  const { name, schema, guard, handler } = definition;

  return async (input, requestedLocale) => {
    const locale = hasLocale(LOCALES, requestedLocale) ? requestedLocale : DEFAULT_LOCALE;
    const requestId = randomUUID();
    let userId: string | null = null;

    try {
      const parsed = schema.safeParse(input);
      if (!parsed.success) return await validationFailure(parsed.error, locale);

      const access = await guard(parsed.data);
      if (!access.ok) return await failure(access.code, locale);
      userId = access.value.userId;

      const log = logger.child({ requestId, action: name, userId });
      const outcome = await handler(parsed.data, { userId, locale, requestId, log });
      if (!outcome.ok) return await failure(outcome.code, locale);
      return { ok: true, data: outcome.value };
    } catch (error) {
      unstable_rethrow(error);
      if (error instanceof AppError) return failure(error.code, locale);
      reportError(error, {
        boundary: "action",
        action: name,
        userId,
        inputKeys: keysOf(input),
        requestId,
        locale,
      });
      return failure("UNEXPECTED", locale);
    }
  };
}
