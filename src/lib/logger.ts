/**
 * Structured logger: one JSON line per entry, with a level, an event name, a timestamp
 * and the given fields (request id, user id, entity ids). Never pass names, emails,
 * phones, codes, tokens or bodies: keys that look like them are redacted anyway, at
 * any depth, so a mistake does not reach the logs.
 *
 * Works on the server (Vercel collects stdout and stderr) and in the browser console.
 */

type Level = "debug" | "info" | "warn" | "error";
export type LogFields = Record<string, unknown>;

export const REDACTED = "[redacted]";

/** Keys redacted when the normalised key (lower case, letters and digits only) contains one. */
const REDACTED_KEY_FRAGMENTS = [
  "email",
  "phone",
  "firstname",
  "lastname",
  "fullname",
  "birth",
  "address",
  "password",
  "secret",
  "token",
  "otp",
  "cookie",
  "authorization",
  "answer",
  "body",
];

/** Keys redacted only when they match exactly: too short to match inside other keys. */
const REDACTED_KEYS = new Set(["name", "code", "input", "values", "ip"]);

function isRedactedKey(key: string): boolean {
  const normalised = key.toLowerCase().replace(/[^a-z0-9]/g, "");
  return (
    REDACTED_KEYS.has(normalised) ||
    REDACTED_KEY_FRAGMENTS.some((fragment) => normalised.includes(fragment))
  );
}

function serialiseError(error: Error) {
  const digest = "digest" in error ? error.digest : undefined;
  return {
    name: error.name,
    message: error.message,
    ...(typeof digest === "string" ? { digest } : {}),
    ...(error.stack ? { stack: error.stack } : {}),
  };
}

function redact(value: unknown): unknown {
  if (value instanceof Error) return serialiseError(value);
  if (Array.isArray(value)) return value.map(redact);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        isRedactedKey(key) ? REDACTED : redact(entry),
      ]),
    );
  }
  return value;
}

const WRITERS: Record<Level, (line: string) => void> = {
  debug: (line) => console.log(line),
  info: (line) => console.log(line),
  warn: (line) => console.warn(line),
  error: (line) => console.error(line),
};

export type Logger = {
  [L in Level]: (event: string, fields?: LogFields) => void;
} & {
  /** A logger that adds `bindings` (for example `{ requestId }`) to every entry. */
  child: (bindings: LogFields) => Logger;
};

function createLogger(bindings: LogFields): Logger {
  const write =
    (level: Level) =>
    (event: string, fields: LogFields = {}) => {
      const entry = redact({ ...bindings, ...fields }) as LogFields;
      WRITERS[level](JSON.stringify({ level, time: new Date().toISOString(), event, ...entry }));
    };
  return {
    debug: write("debug"),
    info: write("info"),
    warn: write("warn"),
    error: write("error"),
    child: (more) => createLogger({ ...bindings, ...more }),
  };
}

export const logger = createLogger({});
