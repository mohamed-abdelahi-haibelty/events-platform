"use server";

import { and, asc, eq, isNull, or } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";

import { user } from "@/db/schema/auth";
import { events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { sponsorInquiries } from "@/db/schema/sponsor-inquiries";
import { trackServer } from "@/lib/analytics/server";
import { passesBotCheck } from "@/lib/auth/bot-check";
import { clientAddress } from "@/lib/auth/request-protection";
import { requireEventAccess } from "@/lib/authz";
import { DEFAULT_LOCALE, LOCALES, SPONSOR_INQUIRIES, type Locale } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { fail, ok } from "@/lib/errors/result";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";
import { allowAnyone, createSafeAction } from "@/lib/safe-action";
import { phoneSchema } from "@/features/profile/lib/phone";

import { acceptsSponsorInquiries, inquiryRecipient } from "./lib/rules";
import { inquiryStatusChangeSchema, sponsorInquiryFormSchema } from "./schemas";

const DAY_SECONDS = 86_400;

/** The browser schema, with the full phone parser (kept out of the public page). */
const submitSchema = sponsorInquiryFormSchema.extend({
  phone: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((value) => value || null)
    .pipe(phoneSchema.nullable()),
});

const asLocale = (value: string | null | undefined): Locale | null =>
  LOCALES.find((locale) => locale === value) ?? null;

/** The agency's address, else the first administrator (an address always exists). */
async function agencyAddress() {
  if (serverEnv.AGENCY_CONTACT_EMAIL) return serverEnv.AGENCY_CONTACT_EMAIL;
  const { db } = await import("@/db");
  const [admin] = await db
    .select({ email: user.email })
    .from(user)
    .where(and(eq(user.role, "admin"), or(isNull(user.banned), eq(user.banned, false))))
    .orderBy(asc(user.createdAt))
    .limit(1);
  return admin?.email ?? null;
}

/**
 * A visitor (no account needed) writes to the organizer of an event seeking sponsors.
 * Robots: a filled honeypot looks accepted but stores nothing; then a per-address
 * limit, Turnstile and a per-email limit. The inquiry and both emails (to the
 * organizer, reply-to the sponsor; an acknowledgement to the sponsor) commit together.
 * Nothing here reads registrations: the organizer only ever gets what the sponsor typed.
 */
export const submitSponsorInquiryAction = createSafeAction({
  name: "sponsors.submitInquiry",
  schema: submitSchema,
  guard: allowAnyone,
  async handler(input, { locale }) {
    if (input.website) return ok({ sent: true });
    const secret = serverEnv.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
    const requestHeaders = await headers();
    // Lazy: the outbox opens the database pool on import (builds have no database).
    const [{ db }, { enqueue }, { kickOutbox }] = await Promise.all([
      import("@/db"),
      import("@/lib/email/outbox"),
      import("@/lib/email/kick"),
    ]);
    // Address first: random email addresses cannot create unbounded per-email rows.
    const byAddress = await consumeRateLimit(
      db,
      rateLimitKey("sponsor-inquiry-ip", clientAddress(requestHeaders), secret),
      SPONSOR_INQUIRIES.perIpPerDay,
      DAY_SECONDS,
    );
    if (!byAddress.allowed) return fail("RATE_LIMITED");
    if (!(await passesBotCheck(input.turnstileToken, "sponsor-inquiry")))
      return fail("BOT_CHECK_FAILED");

    const [event] = await db
      .select({
        status: events.status,
        seekingSponsors: events.seekingSponsors,
        organizerId: events.organizerId,
        contentLocale: events.contentLocale,
        sponsorContactEmail: events.sponsorContactEmail,
        organizerStatus: organizers.status,
        organizerContactEmail: organizers.contactEmail,
        ownerEmail: user.email,
        ownerLocale: user.locale,
      })
      .from(events)
      .leftJoin(organizers, eq(events.organizerId, organizers.id))
      .leftJoin(user, eq(organizers.ownerUserId, user.id))
      .where(eq(events.id, input.eventId))
      .limit(1);
    if (!event || !acceptsSponsorInquiries(event)) return fail("SPONSOR_INQUIRY_UNAVAILABLE");
    const recipient = inquiryRecipient({
      ...event,
      agencyEmail: event.organizerId === null ? await agencyAddress() : null,
    });
    if (!recipient) return fail("SPONSOR_INQUIRY_UNAVAILABLE");

    const byEmail = await consumeRateLimit(
      db,
      rateLimitKey("sponsor-inquiry-email", input.email, secret),
      SPONSOR_INQUIRIES.perEmailPerDay,
      DAY_SECONDS,
    );
    if (!byEmail.allowed) return fail("RATE_LIMITED");

    const recipientLocale =
      event.organizerId === null
        ? DEFAULT_LOCALE
        : (asLocale(event.ownerLocale) ?? asLocale(event.contentLocale) ?? DEFAULT_LOCALE);
    const titles = await db
      .select({ locale: eventTranslations.locale, title: eventTranslations.title })
      .from(eventTranslations)
      .where(eq(eventTranslations.eventId, input.eventId))
      .limit(LOCALES.length);
    const titleIn = (wanted: Locale) =>
      (
        titles.find((entry) => entry.locale === wanted) ??
        titles.find((entry) => entry.locale === event.contentLocale) ??
        titles[0]
      )?.title;
    const organizerTitle = titleIn(recipientLocale);
    const sponsorTitle = titleIn(locale);
    if (!organizerTitle || !sponsorTitle) throw new Error("Event without translation");

    await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(sponsorInquiries)
        .values({
          eventId: input.eventId,
          name: input.name,
          company: input.company,
          email: input.email,
          phone: input.phone,
          message: input.message,
          locale,
        })
        .returning({ id: sponsorInquiries.id });
      if (!created) throw new Error("Inquiry not stored");
      await enqueue(
        tx,
        "sponsor-inquiry",
        recipient,
        {
          inboxEventId: event.organizerId === null ? null : input.eventId,
          inquiryId: created.id,
          eventTitle: organizerTitle,
          name: input.name,
          company: input.company,
          email: input.email,
          phone: input.phone,
          message: input.message,
        },
        {
          locale: recipientLocale,
          priority: "notice",
          dedupeKey: `sponsor-inquiry:${created.id}`,
        },
      );
      await enqueue(
        tx,
        "sponsor-inquiry-received",
        input.email,
        { eventTitle: sponsorTitle },
        { locale, priority: "notice", dedupeKey: `sponsor-inquiry-received:${created.id}` },
      );
    });
    kickOutbox();
    trackServer(requestHeaders.get("dnt"), "sponsor_inquiry_submitted", {});
    return ok({ sent: true });
  },
});

/** Only the owner of the inquiry's event (an organizer's event) may change it. */
async function requireInquiryOwner({ inquiryId }: { inquiryId: string }) {
  const { db } = await import("@/db");
  const [inquiry] = await db
    .select({ eventId: sponsorInquiries.eventId })
    .from(sponsorInquiries)
    .where(eq(sponsorInquiries.id, inquiryId))
    .limit(1);
  if (!inquiry) return fail("FORBIDDEN");
  const access = await requireEventAccess(inquiry.eventId, "manage");
  if (!access.ok) return access;
  if (access.value.organizerId === null) return fail("FORBIDDEN");
  return ok({ userId: access.value.userId });
}

/** The organizer files an inquiry: new, read, replied or archived. */
export const updateSponsorInquiryStatusAction = createSafeAction({
  name: "sponsors.updateStatus",
  schema: inquiryStatusChangeSchema,
  guard: requireInquiryOwner,
  async handler({ inquiryId, status }) {
    const { db } = await import("@/db");
    await db.update(sponsorInquiries).set({ status }).where(eq(sponsorInquiries.id, inquiryId));
    return ok({ status });
  },
});
