/**
 * Typed, validated environment variables.
 *
 * - `publicEnv`: `NEXT_PUBLIC_*` values, safe on the server and in the browser.
 * - `serverEnv`: server-only values. Reading it in the browser throws.
 *
 * `next.config.ts` imports this module, so `next dev` and `next build` stop with a
 * readable message when a variable is missing or malformed.
 *
 * Database URLs are required at the access/command boundary so static builds and
 * liveness stay independent of database availability. Other service variables are
 * optional until wired; present values are always validated. Do not use `@/` imports here:
 * this file is loaded by `next.config.ts` outside the bundler.
 */
import { z } from "zod";

/** Treat `KEY=` (empty string) in a .env file as "not set". */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/, error: "must be a postgres:// URL" });
const httpsOrLocalUrl = z.url({ protocol: /^https?$/, error: "must be an http(s) URL" });

export const publicEnvSchema = z
  .object({
    NEXT_PUBLIC_APP_URL: httpsOrLocalUrl,
    NEXT_PUBLIC_DEVELOPER_URL: optional(
      z.url({ protocol: /^https$/, error: "must be an https URL" }),
    ),
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: optional(z.string().min(1)),
    NEXT_PUBLIC_QR_PUBLIC_KEYS: optional(z.string().min(1)),
    NEXT_PUBLIC_SENTRY_DSN: optional(httpsOrLocalUrl),
    NEXT_PUBLIC_POSTHOG_KEY: optional(z.string().min(1)),
    NEXT_PUBLIC_POSTHOG_HOST: optional(httpsOrLocalUrl),
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: optional(z.string().min(1)),
  })
  .superRefine((env, context) => {
    if (!env.NEXT_PUBLIC_POSTHOG_HOST) return;
    const host = new URL(env.NEXT_PUBLIC_POSTHOG_HOST);
    if (
      host.origin === new URL(env.NEXT_PUBLIC_APP_URL).origin ||
      host.hostname.endsWith(".vercel.app")
    ) {
      context.addIssue({
        code: "custom",
        path: ["NEXT_PUBLIC_POSTHOG_HOST"],
        message: "must use direct PostHog ingestion or its managed proxy, outside Vercel",
      });
    }
  });

export const serverEnvSchema = z
  .object({
    APP_ENV: z.enum(["development", "test", "preview", "production"], {
      error: "must be one of development, test, preview, production",
    }),
    // Set by Vercel on every deployment; absent locally.
    VERCEL_GIT_COMMIT_SHA: optional(z.string().min(1)),

    DATABASE_URL: optional(postgresUrl),
    DATABASE_URL_UNPOOLED: optional(postgresUrl),
    TEST_DATABASE_URL: optional(postgresUrl),

    BETTER_AUTH_SECRET: optional(z.string().min(32, "must be at least 32 characters")),
    BETTER_AUTH_URL: optional(httpsOrLocalUrl),
    CLOUDFLARE_ORIGIN_SECRET: optional(z.string().min(32).max(128)),
    INITIAL_ADMIN_EMAIL: optional(z.email().max(254)),
    /** Receives sponsor inquiries for events added by the platform (no organizer). */
    AGENCY_CONTACT_EMAIL: optional(z.email().max(254)),

    RESEND_API_KEY: optional(z.string().startsWith("re_", "must start with re_")),
    EMAIL_FROM: optional(z.string().min(3)),
    EMAIL_DAILY_LIMIT: optional(z.coerce.number().int().positive()),
    EMAIL_ALLOWLIST: optional(
      z
        .string()
        .transform((value) =>
          value
            .split(",")
            .map((entry) => entry.trim())
            .filter(Boolean),
        )
        .pipe(z.array(z.email())),
    ),

    CLOUDINARY_CLOUD_NAME: optional(z.string().min(1)),
    CLOUDINARY_API_KEY: optional(z.string().min(1)),
    CLOUDINARY_API_SECRET: optional(z.string().min(1)),

    /** Ed25519 PKCS#8 key, base64url (`scripts/generate-qr-keys.ts`). */
    QR_SIGNING_PRIVATE_KEY: optional(
      z.string().regex(/^[A-Za-z0-9_-]{60,128}$/, "must be a base64url PKCS#8 key"),
    ),
    QR_SIGNING_KEY_ID: optional(
      z.string().regex(/^[A-Za-z0-9]{1,16}$/, "must be 1–16 letters or digits"),
    ),

    /** Web push (`scripts/generate-vapid-keys.ts`): all three, or none (push off). */
    VAPID_PUBLIC_KEY: optional(
      z.string().regex(/^[A-Za-z0-9_-]{87}$/, "must be a base64url P-256 public key"),
    ),
    VAPID_PRIVATE_KEY: optional(
      z.string().regex(/^[A-Za-z0-9_-]{43}$/, "must be a base64url P-256 private key"),
    ),
    VAPID_SUBJECT: optional(
      z
        .string()
        .regex(/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/, "must be a mailto: or https: URL"),
    ),

    SENTRY_DSN: optional(httpsOrLocalUrl),
    SENTRY_AUTH_TOKEN: optional(z.string().min(1)),
    SENTRY_ORG: optional(z.string().min(1)),
    SENTRY_PROJECT: optional(z.string().min(1)),

    // Read-only provider access for the weekly usage report (each optional: a missing
    // one shows that service as unavailable).
    NEON_API_KEY: optional(z.string().min(1)),
    NEON_PROJECT_ID: optional(z.string().regex(/^[a-z0-9-]+$/, "must be a Neon project id")),
    SENTRY_MANAGEMENT_TOKEN: optional(z.string().min(1)),
    POSTHOG_PERSONAL_API_KEY: optional(z.string().min(1)),
    POSTHOG_PROJECT_ID: optional(z.string().regex(/^\d+$/, "must be a numeric project id")),

    TURNSTILE_SECRET_KEY: optional(z.string().min(1)),
    BACKUP_DATABASE_URL: optional(
      z
        .url({ protocol: /^postgres(ql)?$/ })
        .refine(
          (value) => !new URL(value).hostname.includes("-pooler"),
          "must be a direct Postgres URL",
        ),
    ),
    BACKUP_TRIGGER_SECRET: optional(z.string().min(32)),
    BACKUP_AGE_RECIPIENT: optional(z.string().regex(/^age1[0-9a-z]+$/)),
    BLOB_READ_WRITE_TOKEN: optional(z.string().min(1)),
    CRON_SECRET: optional(z.string().min(16, "must be at least 16 characters")),
    // Pre-launch gate (src/lib/launch-gate.ts): set to hide the site behind a coming-soon page.
    LAUNCH_ACCESS_KEY: optional(z.string().min(32, "must be at least 32 characters")),

    E2E_TEST_MODE: optional(
      z
        .enum(["1", "0", "true", "false"], { error: "must be 1, 0, true or false" })
        .transform((v) => v === "1" || v === "true"),
    ),
  })
  .refine(
    (env) =>
      [env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, env.VAPID_SUBJECT].filter(Boolean).length %
        3 ===
      0,
    {
      path: ["VAPID_PUBLIC_KEY"],
      error: "set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT together",
    },
  )
  .refine((env) => !(env.APP_ENV === "production" && env.E2E_TEST_MODE === true), {
    path: ["E2E_TEST_MODE"],
    error: "must never be enabled in production",
  });

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

export class EnvError extends Error {
  override name = "EnvError";
}

type Source = Record<string, string | undefined>;

type ParseResult<T> = { ok: true; data: T } | { ok: false; problems: string[] };

function parseSource<T extends z.ZodType>(schema: T, source: Source): ParseResult<z.infer<T>> {
  const result = schema.safeParse(source);
  if (result.success) return { ok: true, data: result.data };

  // Only variable names and rule messages are reported, never values (they may be secrets).
  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join(".") || "(root)";
    const key = issue.path[0];
    const isMissing = typeof key === "string" && (source[key] ?? "") === "";
    return `  - ${name}: ${isMissing ? "is required but not set" : issue.message}`;
  });
  return { ok: false, problems };
}

function toEnvError(problems: string[]): EnvError {
  return new EnvError(
    `Invalid environment variables:\n${problems.join("\n")}\n` +
      "See .env.example for the full list.",
  );
}

function parseOrThrow<T extends z.ZodType>(schema: T, source: Source): z.infer<T> {
  const result = parseSource(schema, source);
  if (!result.ok) throw toEnvError(result.problems);
  return result.data;
}

export function parsePublicEnv(source: Source): PublicEnv {
  return parseOrThrow(publicEnvSchema, source);
}

export function parseServerEnv(source: Source): ServerEnv {
  return parseOrThrow(serverEnvSchema, source);
}

const isServer = typeof window === "undefined";

// Each NEXT_PUBLIC_ variable is referenced literally so Next.js inlines it into the
// browser bundle; `process.env` cannot be enumerated in the browser.
const publicResult = parseSource(publicEnvSchema, {
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_DEVELOPER_URL: process.env.NEXT_PUBLIC_DEVELOPER_URL,
  NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
  NEXT_PUBLIC_QR_PUBLIC_KEYS: process.env.NEXT_PUBLIC_QR_PUBLIC_KEYS,
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
  NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
  NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
});
const serverResult = isServer ? parseSource(serverEnvSchema, process.env) : null;

// Report every problem at once, so one run lists everything that needs fixing.
const problems = [
  ...(publicResult.ok ? [] : publicResult.problems),
  ...(serverResult && !serverResult.ok ? serverResult.problems : []),
];
if (!publicResult.ok || (serverResult && !serverResult.ok)) throw toEnvError(problems);

export const publicEnv: PublicEnv = publicResult.data;

export const serverEnv: ServerEnv =
  serverResult?.ok === true
    ? serverResult.data
    : new Proxy({} as ServerEnv, {
        get() {
          throw new EnvError("serverEnv was read in the browser. Use publicEnv instead.");
        },
      });

/** Build metadata inlined by `next.config.ts` (`env.APP_COMMIT_SHA`). Not a secret. */
export const buildInfo = {
  commitSha: process.env.APP_COMMIT_SHA ?? "unknown",
} as const;
