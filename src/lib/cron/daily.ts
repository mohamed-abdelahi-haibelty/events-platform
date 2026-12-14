import "server-only";

import { purgeAuth } from "../auth/maintenance";
import { listAssetFolder, deleteAssets } from "../cloudinary/admin";
import { cleanOrphanedMedia } from "../cloudinary/orphans";
import { MEDIA_KIND_RULES } from "../cloudinary/media";
import { sendAdminDailySummary } from "../admin/daily-summary";
import { purgeRejectedOrganizerDocuments } from "../retention/organizer-documents";
import { EMAIL, EVENT_CANCELLATION, MEDIA, PUSH } from "../config";
import { purgeEmail } from "../email/maintenance";
import { serverEnv } from "../env";
import { queueEventCancelledEmails } from "../email/event-cancelled";
import { drainOutbox } from "../email/outbox";
import { reportError } from "../errors/report";
import { runCronSteps, type CronStep } from "./run-steps";

/**
 * The once-a-day job (`/api/cron/daily`, scheduled in `vercel.json`). Later features
 * append their steps here; every step must be bounded.
 */
export const DAILY_STEPS: CronStep[] = [
  { name: "auth-purge", run: (now) => purgeAuth(now) },
  {
    name: "organizer-documents-retention",
    run: async (now) => {
      const [{ db }, { serverCredentials }] = await Promise.all([
        import("@/db"),
        import("../cloudinary/server"),
      ]);
      const credentials = serverCredentials();
      return purgeRejectedOrganizerDocuments(now, {
        db,
        remove: (ids) => deleteAssets(credentials, ids, MEDIA_KIND_RULES.private_document.delivery),
      });
    },
  },
  // Deletion requests past their due date (never one flagged for an administrator);
  // before the summary, so it counts what is still waiting.
  {
    name: "data-request-erasure",
    run: async (now) => {
      const [{ db }, { eraseDueDeletions }] = await Promise.all([
        import("@/db"),
        import("@/features/privacy/erasure"),
      ]);
      const result = await eraseDueDeletions(db, now);
      if (result.cancelledEventIds.length > 0) {
        const [{ revalidateTag }, { eventCountTag }] = await Promise.all([
          import("next/cache"),
          import("../cache/tags"),
        ]);
        for (const eventId of new Set(result.cancelledEventIds))
          revalidateTag(eventCountTag(eventId), { expire: 0 });
      }
      return { erased: result.erased, released: result.cancelledEventIds.length };
    },
  },
  // Before the outbox drain, so the summary goes out in the same run.
  {
    name: "admin-summary",
    run: async (now) => {
      const { db } = await import("@/db");
      return sendAdminDailySummary(db, now);
    },
  },
  // Mondays only, also before the drain: provider usage against the free limits.
  {
    name: "usage-report",
    run: async (now) => {
      const [{ db }, { sendUsageReport }] = await Promise.all([
        import("@/db"),
        import("../usage/report"),
      ]);
      return sendUsageReport(db, now);
    },
  },
  // Registrants of a cancelled event the cancelling request did not reach (large events).
  {
    name: "event-cancelled-notices",
    run: async (now) => {
      const { db } = await import("@/db");
      return queueEventCancelledEmails(db, { now, limit: EVENT_CANCELLATION.cronBatch });
    },
  },
  {
    name: "card-resend",
    run: async () => {
      const [{ db }, { queuePendingCardResends }] = await Promise.all([
        import("@/db"),
        import("@/features/cards/resend-service"),
      ]);
      return queuePendingCardResends(db);
    },
  },
  // Before the outbox drain, so the first reminders go out in the same morning run.
  {
    name: "reminders",
    run: async (now) => {
      const [{ db }, { enqueueReminders }] = await Promise.all([
        import("@/db"),
        import("@/features/registrations/reminders"),
      ]);
      return enqueueReminders(db, { now });
    },
  },
  // Event day, day before and the weekly "for you": in-app rows and push, before the drain.
  {
    name: "day-notifications",
    run: async (now) => {
      const [{ db }, { enqueueDayNotifications }] = await Promise.all([
        import("@/db"),
        import("@/features/notifications/daily"),
      ]);
      return enqueueDayNotifications(db, { now });
    },
  },
  {
    name: "registration-digests",
    run: async (now) => {
      const [{ db }, { enqueueRegistrationDigests }] = await Promise.all([
        import("@/db"),
        import("@/features/notifications/registration-digest"),
      ]);
      return enqueueRegistrationDigests(db, now);
    },
  },
  {
    name: "scanner-mornings",
    run: async (now) => {
      const [{ db }, { enqueueScannerMornings }] = await Promise.all([
        import("@/db"),
        import("@/features/notifications/scanner-morning"),
      ]);
      return enqueueScannerMornings(db, now);
    },
  },
  // The day after an event ends, its organizer hears the report is ready (same run's drain).
  {
    name: "report-ready",
    run: async (now) => {
      const [{ db }, { queueReportReadyEmails }] = await Promise.all([
        import("@/db"),
        import("@/features/reports/ready"),
      ]);
      return queueReportReadyEmails(db, { now });
    },
  },
  // Upcoming events without the QR option: their owner hears about it (same run's drain).
  {
    name: "option-reminders",
    run: async (now) => {
      const [{ db }, { enqueueOptionReminders }] = await Promise.all([
        import("@/db"),
        import("@/features/options/reminders"),
      ]);
      return enqueueOptionReminders(db, { now });
    },
  },
  // The sensitive-action log keeps two years; this is its only deleter.
  {
    name: "audit-log-retention",
    run: async () => {
      const [{ db }, { purgeExpiredAuditEntries }] = await Promise.all([
        import("@/db"),
        import("@/features/audit/retention"),
      ]);
      return purgeExpiredAuditEntries(db);
    },
  },
  // Sponsor inquiries are kept 12 months after their event ends.
  {
    name: "sponsor-inquiries-retention",
    run: async (now) => {
      const [{ db }, { purgeExpiredSponsorInquiries }] = await Promise.all([
        import("@/db"),
        import("@/features/sponsors/retention"),
      ]);
      return purgeExpiredSponsorInquiries(db, now);
    },
  },
  { name: "email-outbox", run: (now) => drainOutbox({ limit: EMAIL.cronBatchSize, now }) },
  {
    name: "push-outbox",
    run: async (now) => {
      const { drainPushOutbox } = await import("../push/outbox");
      return drainPushOutbox({ limit: PUSH.cronBatchSize, now });
    },
  },
  { name: "email-purge", run: (now) => purgeEmail(now) },
  {
    name: "push-purge",
    run: async (now) => (await import("../push/maintenance")).purgePush(now),
  },
  {
    name: "media-orphans",
    run: async (now) => {
      if (serverEnv.APP_ENV !== "production") return { skipped: 1 };
      const [{ db }, { serverCredentials }] = await Promise.all([
        import("@/db"),
        import("../cloudinary/server"),
      ]);
      const credentials = serverCredentials();
      return cleanOrphanedMedia(now, {
        db,
        appEnv: serverEnv.APP_ENV,
        list: (folder, cursor) =>
          listAssetFolder(credentials, folder, {
            maxResults: MEDIA.cleanupPageSize,
            ...(cursor ? { cursor } : {}),
          }),
        remove: (ids, type) => deleteAssets(credentials, ids, type),
      });
    },
  },
];

/** Runs the steps, then records the run's summary for the administrator overview. */
export async function runDailyCron(now: Date = new Date()) {
  const started = new Date();
  const result = await runCronSteps("daily", DAILY_STEPS, now);
  try {
    const [{ db }, { recordCronRun, summarizeCronRun }] = await Promise.all([
      import("@/db"),
      import("./last-run"),
    ]);
    await recordCronRun(db, summarizeCronRun(result.steps, started, new Date()));
  } catch (error) {
    // The run itself is done; only its overview line is missing.
    reportError(error, { boundary: "route", route: "/api/cron/daily" });
  }
  return result;
}
