/**
 * Product-wide constants. Never hardcode these values elsewhere.
 * Secrets and deployment-specific values live in `env.ts`, not here.
 */

/**
 * Product name, confirmed by the owner. Shown in the logo wordmark and page titles.
 * The Arabic name ("فعاليات HEC") comes from the translation catalogues.
 */
export const APP_NAME = "HEC Événements";

export const LOCALES = ["fr", "ar", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "fr";

/** Locales written right-to-left. */
export const RTL_LOCALES: readonly Locale[] = ["ar"];

/**
 * Version of the privacy policy shown on the privacy page. A participant accepts this
 * version when registering, and it is stored with the registration: change it every
 * time the policy text changes. The text is a placeholder until the client supplies it.
 */
export const PRIVACY_POLICY_VERSION = "0.1";

/** IANA time zone used when an event does not specify one. Dates are stored in UTC. */
export const DEFAULT_TIME_ZONE = "Africa/Nouakchott";

/** ISO 3166-1 alpha-2 country used as the default for phone numbers and addresses. */
export const DEFAULT_COUNTRY_CODE = "MR";

/** Bounded per-instance TCP pool; short idle timeout supports Fluid suspension. */
export const DATABASE_POOL = {
  max: 5,
  idleTimeoutMillis: 5_000,
  connectionTimeoutMillis: 10_000,
  statement_timeout: 10_000,
  idle_in_transaction_session_timeout: 10_000,
} as const;
