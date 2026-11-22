import "server-only";

import { subMonths } from "date-fns";
import { eq, inArray, lt } from "drizzle-orm";

import type { Database } from "@/db";
import { events } from "@/db/schema/events";
import { sponsorInquiries } from "@/db/schema/sponsor-inquiries";
import { SPONSOR_INQUIRIES } from "@/lib/config";

/**
 * Deletes the inquiries of events that ended more than 12 months ago. One bounded
 * statement per run; the next day's run continues if more remain.
 */
export async function purgeExpiredSponsorInquiries(db: Database, now: Date) {
  const cutoff = subMonths(now, SPONSOR_INQUIRIES.retentionMonths);
  const expired = db
    .select({ id: sponsorInquiries.id })
    .from(sponsorInquiries)
    .innerJoin(events, eq(events.id, sponsorInquiries.eventId))
    .where(lt(events.endsAt, cutoff))
    .limit(SPONSOR_INQUIRIES.purgeBatchSize);
  const deleted = await db
    .delete(sponsorInquiries)
    .where(inArray(sponsorInquiries.id, expired))
    .returning({ id: sponsorInquiries.id });
  return { deleted: deleted.length };
}
