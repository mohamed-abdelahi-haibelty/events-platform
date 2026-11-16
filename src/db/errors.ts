/** Postgres `unique_violation`. */
const UNIQUE_VIOLATION = "23505";

type PgError = { code?: unknown; constraint?: unknown; cause?: unknown };

/**
 * Whether `error` (or an error it wraps, as Drizzle wraps the driver's) is a unique
 * violation of `constraint`. Call sites translate it into an expected error code.
 */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && typeof current === "object" && current !== null; depth += 1) {
    const candidate = current as PgError;
    if (candidate.code === UNIQUE_VIOLATION && candidate.constraint === constraint) return true;
    current = candidate.cause;
  }
  return false;
}
