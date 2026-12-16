/**
 * Product-wide constants. Never hardcode these values elsewhere.
 * Secrets and deployment-specific values live in `env.ts`, not here.
 */

/**
 * Product name, confirmed by the owner: "Events.mr", written in Latin script in every
 * language (Arabic included). HEC is the company that operates the platform: copy about
 * moderation, verification, card design and invoices keeps saying "HEC".
 */
export const APP_NAME = "Events.mr";

/** The agency (HEC) that runs the platform, credited in email footers. */
export const AGENCY_NAME = "Hamed Events & Communication";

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

/**
 * Email sending (Resend Pro: no daily cap). Sends are counted per UTC day in
 * `email_daily_usage` for the admin dashboard and the usage report.
 */
export const EMAIL = {
  /** Attempts before a queued email is marked as permanently failed. */
  maxAttempts: 5,
  /** Wait before attempt n + 1 after attempt n failed (index n - 1). */
  retryDelaysSeconds: [60, 5 * 60, 30 * 60, 2 * 60 * 60],
  /** How long a claimed row stays invisible to other drains while it is being sent. */
  claimLeaseSeconds: 5 * 60,
  providerTimeoutMs: 5_000,
  /** Rows sent right after a response by `kickOutbox()`. */
  kickBatchSize: 5,
  /**
   * `kickOutbox()` sends rows queued this recently first, so the email a person just
   * caused never waits behind an older backlog (staging has no cron to clear it).
   */
  kickFreshSeconds: 60,
  /** Rows sent by one cron run. Bounded, whatever the queue length. */
  cronBatchSize: 100,
  /** Finished outbox rows (sent, failed, suppressed) are purged after this many days. */
  retentionDays: 30,
  /** Captured test emails are purged after this many days (non-production only). */
  testMailboxRetentionDays: 2,
  /** Rows deleted per purge statement, so one cron run never does unbounded work. */
  purgeBatchSize: 1_000,
} as const;

/** Queue order: lower first. Verification codes are never queued (`sendNow`). */
/** Lower sends first; `bulk` (one email per registrant of a cancelled event) goes last. */
export const EMAIL_PRIORITY = { card: 1, notice: 2, reminder: 3, bulk: 4 } as const;
export type EmailPriority = keyof typeof EMAIL_PRIORITY;

/** Passwordless authentication policy. All durations are seconds. */
export const AUTH = {
  codeLength: 6,
  codeSeconds: 600,
  codeAttempts: 3,
  cacheSeconds: 300,
  sessionSeconds: 60 * 60 * 24 * 7,
  sessionUpdateSeconds: 60 * 60 * 24,
  resendSeconds: 60,
  emailRequestsPerHour: 5,
  ipRequestsPerHour: 20,
  verificationsPerMinute: 30,
  retentionSeconds: 2 * 24 * 60 * 60,
  purgeBatchSize: 1000,
} as const;

/**
 * Reference lists (domains, event types, cities). Each list is read in full and cached,
 * so the bound keeps a cached read small; the seeded lists hold fewer than 20 entries.
 */
export const TAXONOMY = { maxEntriesPerList: 500 } as const;

/**
 * Bounded keyset pages: an event's day editor (long events use nextDayCursor) and the
 * public calendar (cards per "Load more"; a "Load more" address shows at most
 * `maxLoadedPages` pages, the most recent ones) and an organizer's public page.
 */
export const EVENTS = {
  daysPageSize: 100,
  listPageSize: 12,
  maxLoadedPages: 10,
  /** Upcoming and past events shown at first on an organizer's public page (each). */
  organizerPageSize: 12,
  /** The most events each list of that page loads; the rest open from "Voir les N". */
  organizerListMax: 120,
} as const;

/**
 * Media (Cloudinary). Uploads are checked against these limits in the browser, when
 * signing, and again when an uploaded asset is saved. Free plan: 25 credits a month.
 */
export const MEDIA = {
  /** Largest file accepted before the browser resizes it, and the stored-size cap. */
  maxUploadBytes: 5 * 1024 * 1024,
  /** Longest edge after the browser resize; the upload preset caps it again. */
  maxEdgePx: 1600,
  /** Signatures granted per user per hour (each upload attempt asks for one). */
  signaturesPerHour: 30,
  /** Upload attempts on a network failure before the uploader shows an error. */
  uploadAttempts: 3,
  /** Weak networks: one attempt may take this long before it is abandoned. */
  uploadTimeoutMs: 120_000,
  /** Lifetime of a private document link; the issuing route authorizes first. */
  privateUrlMaxSeconds: 600,
  /** Unreferenced uploads older than this are deleted by the daily cron. */
  orphanAgeHours: 48,
  /** Admin API pages read per folder per cron run (bounded work). */
  cleanupPagesPerFolder: 4,
  cleanupPageSize: 500,
  /** Cloudinary deletes at most 100 public IDs per call. */
  deleteBatchSize: 100,
  /** Admin and upload API calls from the server. */
  apiTimeoutMs: 10_000,
} as const;

/**
 * Event authoring by organizers. Text limits apply to drafts and submissions alike; an
 * event spans at most `maxDays` calendar days (one editable entry per day).
 */
export const EVENT_AUTHORING = {
  titleMaxLength: 150,
  summaryMaxLength: 300,
  descriptionMaxLength: 5000,
  venueMaxLength: 200,
  addressMaxLength: 300,
  dayLabelMaxLength: 80,
  programMaxItems: 40,
  programTitleMaxLength: 150,
  programSpeakerMaxLength: 120,
  programDescriptionMaxLength: 500,
  audienceMaxLength: 300,
  priceTextMaxLength: 100,
  sponsorNameMaxLength: 120,
  /** An added event's source line ("official poster", "press release"…). */
  sourceLabelMaxLength: 160,
  organizerNameMaxLength: 120,
  cancelReasonMinLength: 5,
  cancelReasonMaxLength: 1000,
  maxCapacity: 1_000_000,
  maxDays: 100,
  /** Minutes each editor step usually takes, for the "time left" estimate. */
  stepMinutes: { basics: 4, schedule: 2, registration: 3, details: 3 },
  /** A new one-day event's proposed end: this long after its start (editable). */
  proposedLengthMinutes: 120,
  /** Pause after the last change before a step is saved automatically. */
  autosaveDelayMs: 1500,
  /** New drafts (created or duplicated) per organizer per hour. */
  draftsPerHour: 30,
  /** Events per page of the organizer's list (keyset pagination). */
  listPageSize: 20,
  /** Latest events the workspace sidebar can show as the current event. */
  sidebarEvents: 50,
} as const;

/** Paid options (QR code and scanning, custom card): quotes, payments, activation. */
export const OPTIONS = {
  /** Currencies an agreed amount can be recorded in; the first is the default. */
  currencies: ["MRU", "EUR", "USD"] as const,
  /** Largest quote, in minor units (20 million in major units; an integer column). */
  maxQuoteMinorUnits: 2_000_000_000,
  /** Organizer's note with a request (expected attendance, dates). */
  requestNoteMaxLength: 1000,
  /** Payment method as typed by the administrator ("virement", "espèces"). */
  paymentMethodMaxLength: 120,
  /** Payment methods offered as one tap; anything else is typed. Stored as these codes. */
  paymentMethods: ["bankily", "cash", "transfer"] as const,
  /** What an administrator notes after a call. */
  callNoteMaxLength: 1000,
  invoiceNumberMaxLength: 60,
  /** Requests per page of the administrator's queue (keyset pagination). */
  queuePageSize: 25,
  /** History entries shown with a request. */
  historyLimit: 50,
  /** Events listed on the organizer's "Mes options" page (most recent first). */
  overviewEvents: 100,
  /**
   * Reminders of the QR option to the owner of an upcoming event without it (email and
   * push, once per kind and event): days left (event time zone) for the first and the
   * last one, and the confirmed registrations that make a crowd worth scanning.
   */
  reminders: { early: [5, 10], late: [1, 3], crowd: 50, eventsPerRun: 200 },
} as const;

/** The organizer's registrant list and its exports. */
export const REGISTRANTS = {
  /** Rows per page of the list (keyset pagination). */
  pageSize: 50,
  /** Latest registrations listed on the event's dashboard. */
  overviewRecentRows: 3,
  /** Longest name or phone search. */
  searchMaxLength: 80,
  /** Rows read per database round trip while an export streams. */
  exportChunkSize: 500,
  /** Largest export; a bigger one is refused with a request to narrow the filters. */
  exportMaxRows: 20_000,
  /** The live list's poll while the tab is visible and the event is active. */
  pollIntervalMs: 30_000,
} as const;

/** Registration questions an event asks (profile fields shared + its own questions). */
export const REGISTRATION_QUESTIONS = {
  /** Custom questions in use (archived ones excluded). */
  maxQuestions: 20,
  /** Every custom question an event keeps, archived ones included (abuse bound). */
  maxStoredQuestions: 60,
  minOptions: 2,
  maxOptions: 30,
  labelMaxLength: 200,
  helpTextMaxLength: 300,
  optionMaxLength: 120,
  shortAnswerMaxLength: 200,
  longAnswerMaxLength: 2000,
} as const;

/** On-site check-in: manual validation and walk-ins. */
export const CHECKIN = {
  /** Shortest name or phone search (characters). */
  searchMinLength: 2,
  searchMaxLength: 80,
  /** Pause after typing before the search runs. */
  searchDebounceMs: 300,
  /** Results shown for one search. */
  searchLimit: 20,
  /** While check-in is open today, the screen refreshes its counts this often. */
  pollIntervalMs: 30_000,
  /** A validation can be undone without a reason for this long, by the person who made it. */
  undoSeconds: 10,
  /** Grace for a slow connection on top of `undoSeconds` (server side only). */
  undoGraceSeconds: 5,
  /** Correction reason length. */
  reasonMinLength: 3,
  reasonMaxLength: 500,
  nameMaxLength: 80,
} as const;

/** Offline scanner protocol and device retention. */
export const SCAN_SYNC = {
  manifestPageSize: 500,
  batchSize: 100,
  batchesPerMinute: 90,
  pollMs: 30_000,
  retryBaseMs: 1_000,
  retryMaxMs: 60_000,
  manifestRetentionMs: 48 * 60 * 60 * 1_000,
  maxFutureSkewMs: 5 * 60 * 1_000,
  requestTimeoutMs: 20_000,
} as const;

/** Registering for events. */
export const REGISTRATION = {
  /** Register attempts per user per hour (repeated submits included). */
  attemptsPerHour: 30,
  /** The public registered count is refreshed at most this often per event. */
  countRefreshSeconds: 60,
  /**
   * The registration page shows the confirmation for this long after registering
   * (it re-renders right after the submit); afterwards it goes to the card.
   */
  confirmationMinutes: 15,
} as const;

/** Registration cards (the card page, the account list, the email). */
export const CARDS = {
  /** Cards listed in the account and kept on the device, newest first. */
  listLimit: 50,
} as const;

/** Card design constraints shared by the editor and renderers. */
export const CARD_DESIGN = {
  minimumContrast: 4.5,
  qrMin: 128,
  qrMax: 200,
  logoMin: 32,
  logoMax: 96,
  customLineMax: 100,
  reviewsPerHour: 20,
  pageSize: 30,
  /** Organizers offered for a new design; the page filters them as one types. */
  organizerLimit: 1000,
  /** Accent under this ratio against the background is hard to see (a hint only). */
  accentHint: 3,
} as const;

/** Bulk card updates share the free plan's existing outbox budget. */
export const CARD_RESEND = { batchSize: 200, cronCampaignLimit: 5 } as const;

/** Telling registrants that an event was cancelled (one email each, low priority). */
export const EVENT_CANCELLATION = {
  /** Emails queued by the cancelling request itself; the daily job queues the rest. */
  requestBatch: 200,
  /** Emails queued per daily run, across all cancelled events. */
  cronBatch: 1000,
} as const;

/** The organizer's participation report (aggregates only; rendered on request). */
export const REPORTS = {
  /** Seconds a computed report may be reused, and the shortest gap between expiries. */
  cacheSeconds: 60,
  /** Longest registration span drawn day by day (longer: only days with registrations). */
  maxSeriesDays: 366,
  /** Cities listed by name; the others are counted together. */
  topCities: 10,
  /** Days after the event's last day the "report ready" email may still be queued. */
  readyCatchUpDays: 2,
  /** Ended events looked at per daily run for the "report ready" email. */
  readyBatch: 200,
} as const;

/** Reminder emails before an event (D-3 and D-1), queued by the daily job. */
export const REMINDERS = {
  /** Days a reminder stays due after its own day, so a missed daily run catches up. */
  catchUpDays: 1,
  /** Registrations read per query by the daily job (keyset batches). */
  batchSize: 500,
  /** Registrations read per daily run, across all events; the rest waits for the next run. */
  maxPerRun: 20_000,
  /** How far ahead the daily job looks for events (D-3 in any time zone). */
  lookaheadDays: 4,
  /** Events the daily job looks at per run (soonest first). */
  eventsPerRun: 500,
  /** "Turn off reminders" link uses per IP address and hour. */
  optOutPerIpPerHour: 30,
  /** Lifetime of the "turn off reminders" link in the email. */
  optOutLinkDays: 60,
} as const;

/** Web push and the in-app notification list (participants). */
export const PUSH = {
  /** How long the push service keeps an undelivered notification. */
  ttlSeconds: 12 * 60 * 60,
  /** Pushes per user and local day, cancellations and changes excepted. */
  dailyCap: 3,
  titleMaxLength: 40,
  bodyMaxLength: 110,
  maxActions: 2,
  /** Waiting for the push service before the attempt counts as a timeout. */
  providerTimeoutMs: 5_000,
  /** Queued rows sent right after a response by `kickOutbox()`. */
  kickBatchSize: 20,
  /** Queued rows sent by one daily run. */
  cronBatchSize: 1_000,
  claimLeaseSeconds: 5 * 60,
  /** Registrants notified per event change or cancellation (one bounded insert). */
  recipientsPerEvent: 5_000,
  /** Active devices per account; the oldest is revoked beyond it. */
  maxDevicesPerUser: 10,
  /** Subscription saves per user and hour (page and service worker). */
  subscribesPerHour: 30,
  /** In-app notifications kept, then purged by the daily job. */
  keepDays: 30,
  /** Rows in the in-app list and the desktop panel. */
  listLimit: 50,
  panelLimit: 5,
  /** Finished outbox rows are purged after this many days. */
  retentionDays: 30,
  /** Rows deleted per purge statement. */
  purgeBatchSize: 1_000,
  /** "For you": at most one a week, on this local weekday (0 Sunday … 4 Thursday). */
  forYouWeekday: 4,
  forYouUsersPerRun: 2_000,
  /** The offer after a registration: at most every 30 days, three times in all. */
  promptSpacingDays: 30,
  promptMaxDismissals: 3,
  defaultQuietHours: { start: "22:00", end: "08:00" },
  icon: "/notifications/icon-192.png",
  badge: "/notifications/badge-96.png",
} as const;

/** Push queue order: lower first. Service information goes before the rest. */
export const PUSH_PRIORITY = {
  event_cancelled: 1,
  event_changed: 1,
  event_day: 2,
  reminder_d1: 3,
  card_updated: 4,
  for_you: 5,
  org_account_events: 4,
  org_capacity: 4,
  org_daily_registrations: 5,
  org_actions: 4,
  event_day_scanner: 2,
  scan_invite: 3,
  admin_queue: 4,
} as const;

/** The participant's "My events" tabs. */
export const MY_EVENTS = {
  /** Registrations per page (keyset pagination). */
  pageSize: 20,
  /** The most cancelled registrations listed under a tab. */
  cancelledMax: 50,
} as const;

/** Organizer applications (one organizer per user in this version). */
export const ORGANIZER = {
  nameMaxLength: 120,
  descriptionMinLength: 30,
  descriptionMaxLength: 2000,
  /** Supporting documents per application: image or PDF, each within `MEDIA.maxUploadBytes`. */
  minDocuments: 1,
  maxDocuments: 3,
  /** Submissions (first application or resubmission) per user per hour. */
  submissionsPerHour: 5,
  /** Settings saves per organizer per hour. */
  profileSavesPerHour: 30,
  /** Name change requests per organizer per hour, and the length of their reason. */
  nameRequestsPerHour: 3,
  nameReasonMaxLength: 500,
  /** The usual answer time promised on the request page (owner decision, 2026-12-10). */
  reviewHours: 48,
  /** A pending request reads "sent" for this long, then "under review". */
  sentHeadlineMinutes: 60,
} as const;

/** Claims of events added by the platform. */
export const CLAIMS = {
  messageMinLength: 10,
  messageMaxLength: 1000,
  /** Claims sent per user per hour. */
  submissionsPerHour: 10,
} as const;

/**
 * Sponsor inquiries: a visitor writes to the organizer of an event seeking sponsors.
 * Public form, so every limit is checked on the server too.
 */
export const SPONSOR_INQUIRIES = {
  nameMaxLength: 120,
  companyMaxLength: 160,
  emailMaxLength: 254,
  messageMinLength: 20,
  messageMaxLength: 2000,
  /** Inquiries accepted per sponsor email address per day. */
  perEmailPerDay: 5,
  /** Inquiries accepted per client address per day (offices share one address). */
  perIpPerDay: 10,
  /** Inquiries of an event are deleted this many months after it ends. */
  retentionMonths: 12,
  /** Rows deleted per cron statement (bounded work). */
  purgeBatchSize: 500,
  /** Inquiries per page of an event's inbox (keyset pagination). */
  pageSize: 30,
} as const;

/** Agency support requests from organizers. */
export const SUPPORT = {
  messageMaxLength: 2000,
  contactMaxLength: 254,
  preferredTimeMaxLength: 120,
  internalNotesMaxLength: 4000,
  publicNoteMaxLength: 2000,
  /** Requests an organizer may send per day (each one sends an email). */
  perOrganizerPerDay: 5,
  /** Rows per page of the organizer's list and of the admin list. */
  pageSize: 20,
  /** Cards per status column of the admin board. */
  boardColumnSize: 20,
  /** Entries in a request's timeline. */
  timelineLimit: 50,
} as const;

/** Administrator console. */
export const ADMIN = {
  /** Rows per page of an admin queue (keyset pagination). */
  pageSize: 20,
  /** Longest name search accepted in a queue. */
  searchMaxLength: 80,
  /** A decision reason, written by an administrator and shown to the applicant. */
  reasonMinLength: 5,
  reasonMaxLength: 1000,
  /** Lifetime of a signed link to a private document, in seconds (5 minutes). */
  documentLinkSeconds: 300,
  /** Audit entries shown on a review page's timeline. */
  timelineLimit: 50,
  /** Administrators receiving the daily summary (bounded work in the cron). */
  summaryMaxRecipients: 50,
  /** Administrative actions that can enqueue a suspension email, per hour and administrator. */
  accountSuspensionsPerHour: 20,
  /** An event waiting for moderation and starting within this many hours is flagged. */
  urgentStartHours: 48,
} as const;

/** Administrator overview (`/admin`): aggregates only, never a person. */
export const DASHBOARD = {
  /** Period selector, in days; `all` has no lower bound. */
  periods: ["7", "30", "90", "all"],
  defaultPeriod: "30",
  /** Seconds the aggregates are reused (private to administrators, tag `admin:stats`). */
  cacheSeconds: 300,
  /** Daily trends of the `all` period cover this many days. */
  trendDays: 90,
  /** Weekly trend (events published) of the `all` period, in weeks. */
  trendWeeks: 26,
  /** Cities, domains and types listed by name; the rest are counted together. */
  breakdownTop: 8,
  /** Events listed in "top events by registrations". */
  topEvents: 5,
} as const;
export type DashboardPeriod = (typeof DASHBOARD.periods)[number];

/** The sensitive-action log (security-privacy.md › Sensitive-Action Log). */
export const AUDIT = {
  /** Entries per page of the log viewer (keyset pagination). */
  pageSize: 50,
  /** Entries in one CSV export of the filtered log (bounded, streamed). */
  exportMaxRows: 10_000,
  /** Entries read per batch while streaming an export. */
  exportBatchSize: 500,
  /** Longest entity id or actor e-mail accepted in a filter. */
  filterMaxLength: 254,
} as const;

/**
 * Days a personal-data request may stay open (`due_at`), shown to the person. Default
 * until the legal basis is confirmed (open question 7).
 */
export const DATA_REQUEST_DUE_DAYS = 30;

/** Personal-data requests (security-privacy.md › Rights). */
export const PRIVACY = {
  detailsMaxLength: 2000,
  noteMaxLength: 2000,
  /** Requests a person may send from the account per day (each one sends an email). */
  requestsPerUserPerDay: 5,
  /** Lifetime of a download authorised by a fresh code, in seconds (10 minutes). */
  downloadSeconds: 600,
  /** Registrations read per batch while streaming a download. */
  exportBatchSize: 200,
  /** Registrations in one download (bounded work). */
  exportMaxRegistrations: 5000,
  /** Rows per page of the admin queue. */
  pageSize: 20,
  /** Open requests due within this many days are reminded in the admin summary. */
  dueSoonDays: 5,
  /** Deletion requests erased automatically per cron run. */
  erasureBatchSize: 20,
  /** Registrations listed for correction on a rectification request. */
  rectificationRegistrations: 50,
  /** Snapshot corrections an administrator may make per hour (each one sends an email). */
  correctionsPerHour: 60,
} as const;

/** Data retention applied by the daily cron (security-privacy.md › Retention). */
export const RETENTION = {
  /** Supporting documents of an organizer rejected more than this many days ago are deleted. */
  rejectedOrganizerDocumentsDays: 90,
  /** Documents deleted per cron run. */
  documentBatchSize: 100,
} as const;

/** Default Open Graph image (1200 × 630 JPEG, under 300 kB), served from `public/`. */
export const DEFAULT_OG_IMAGE_PATH = "/og-default.jpg";

/** Default currency for free-admission search offers. */
export const DEFAULT_CURRENCY = "MRU";

/** One sitemap stays under 50,000 localized URLs; fail closed before needing shards. */
export const SEO = { maxEvents: 5000, maxOrganizers: 5000 } as const;

/**
 * Installed-app settings. Colours are the design system's canvas (`--background` in
 * `globals.css`, checked by a test), used for the browser bar and the splash screen.
 * The start URL carries a source parameter so launches from the home screen are known.
 */
export const PWA = {
  /* eslint-disable no-restricted-syntax -- the manifest and theme-color meta cannot read CSS variables; manifest.test.ts checks the token */
  themeColor: "#efeee9",
  backgroundColor: "#efeee9",
  /* eslint-enable no-restricted-syntax */
  startUrl: "/launch?source=pwa",
  shortcutSource: "pwa-shortcut",
} as const;

/** Organizer card artwork (A6 with 3 mm bleed at 300 dpi) and its fixed info plate. */
export const CARD_ARTWORK = {
  maxBytes: 5 * 1024 * 1024,
  qrMinMm: 32,
  qrMaxMm: 40,
  qrDefaultMm: 37,
  freeLineMax: 40,
  /** Ink text on the accent plate style. */
  ink: "18181B",
  formats: ["jpg", "png", "webp"],
  mimeTypes: ["image/jpeg", "image/png", "image/webp"],
  /** Submissions admins see per page, and the brief note limit. */
  noteMax: 500,
  pageSize: 30,
  submissionsPerHour: 10,
} as const;
