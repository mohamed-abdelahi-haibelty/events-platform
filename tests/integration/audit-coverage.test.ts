import { eq } from "drizzle-orm";
import { v7 } from "uuid";
import type * as SessionModule from "@/lib/authz/session";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { auditLog } from "@/db/schema/audit";
import { cardTemplates } from "@/db/schema/card-templates";
import { eventClaims } from "@/db/schema/claims";
import { dataRequests } from "@/db/schema/data-requests";
import { eventDays } from "@/db/schema/events";
import { organizerDocuments } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { familyOf } from "@/features/audit/lib/families";
import { DEFAULT_CARD_DESIGN } from "@/features/cards/lib/template";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";

import { createTestDatabase } from "../helpers/db";
import { createEvent, createOrganizer, createUser } from "../helpers/factories";

const state = vi.hoisted(() => {
  process.env.APP_ENV = "test";
  process.env.BETTER_AUTH_SECRET = "integration-audit-coverage-secret-32-chars";
  process.env.CLOUDINARY_CLOUD_NAME = "demo";
  process.env.CLOUDINARY_API_KEY = "123";
  process.env.CLOUDINARY_API_SECRET = "secret";
  return { userId: "", role: "user" as "user" | "admin" };
});
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({
  connection: async () => undefined,
  after: (task: () => unknown) => task(),
}));
vi.mock("next/cache", () => ({
  updateTag: () => undefined,
  revalidateTag: () => undefined,
  cacheTag: () => undefined,
  cacheLife: () => undefined,
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => `[${key}]`,
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "hec.session_token=fixture" }),
}));
vi.mock("@/lib/auth/server", () => ({ auth: {} }));
vi.mock("@/lib/analytics/server", () => ({ trackServer: () => undefined }));
vi.mock("@/lib/i18n/navigation", () => ({ getPathname: () => "/" }));
vi.mock("@/lib/email/kick", () => ({ kickOutbox: () => undefined }));
vi.mock("@/lib/authz/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  readSession: async () =>
    state.userId
      ? { ok: true, value: { userId: state.userId, role: state.role } }
      : { ok: false, code: "UNAUTHENTICATED" },
}));
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));

const db = database.db;
const NOW = new Date("2026-11-21T10:00:00Z");
let adminId: string;
let ownerId: string;
let organizerId: string;
let eventId: string;
let dayId: string;

const asAdmin = () => Object.assign(state, { userId: adminId, role: "admin" as const });
const asOwner = () => Object.assign(state, { userId: ownerId, role: "user" as const });
const owner = () => ({ userId: ownerId, role: "user" as const });

beforeEach(async () => {
  await database.reset();
  adminId = (await createUser(db, { role: "admin" })).id;
  ownerId = (await createUser(db, { profileCompletedAt: new Date(), locale: "fr" })).id;
  organizerId = (await createOrganizer(db, { ownerUserId: ownerId })).id;
  const event = await createEvent(
    db,
    {
      organizerId,
      createdBy: ownerId,
      status: "published",
      sourceLabel: null,
      capacity: 100,
      qrEnabled: true,
      customCardEnabled: true,
      startsAt: new Date("2026-11-21T09:00:00Z"),
      endsAt: new Date("2026-11-21T17:00:00Z"),
    },
    {
      days: [
        {
          dayDate: "2026-11-21",
          startsAt: new Date("2026-11-21T09:00:00Z"),
          endsAt: new Date("2026-11-21T17:00:00Z"),
        },
      ],
    },
  );
  eventId = event.id;
  const [day] = await db
    .select({ id: eventDays.id })
    .from(eventDays)
    .where(eq(eventDays.eventId, eventId));
  dayId = day?.id ?? "";
});
afterAll(() => database.close());

async function registration() {
  const userId = (await createUser(db)).id;
  const [row] = await db
    .insert(registrations)
    .values({
      eventId,
      userId,
      sharedProfile: { first_name: "Aïcha", last_name: "Mint Ahmed" },
      consentPolicyVersion: PRIVACY_POLICY_VERSION,
      consentedAt: new Date("2026-11-10T10:00Z"),
      cardToken: v7().replaceAll("-", "").slice(0, 22),
      qrNonce: v7(),
    })
    .returning();
  if (!row) throw new Error("registration not inserted");
  return row;
}

const params = <T>(value: T) => ({ params: Promise.resolve(value) });
const expectOk = (result: { ok: boolean }) => expect(result).toMatchObject({ ok: true });

/** Each sensitive action, through the code path the product uses, and the row it must write. */
const CASES: { action: string; run: () => Promise<unknown> }[] = [
  {
    action: "registrants.exported",
    run: async () => {
      asOwner();
      await registration();
      const { GET } = await import("@/app/api/organizer/events/[id]/registrants/export/route");
      const url = `https://example.test/api/organizer/events/${eventId}/registrants/export?format=csv`;
      const response = await GET(new Request(url), params({ id: eventId }));
      expect(response.status).toBe(200);
      await response.arrayBuffer();
    },
  },
  {
    action: "report.exported",
    run: async () => {
      asOwner();
      const { GET } = await import("@/app/api/organizer/events/[id]/report/export/route");
      const url = `https://example.test/api/organizer/events/${eventId}/report/export?locale=fr`;
      expect((await GET(new Request(url), params({ id: eventId }))).status).toBe(200);
    },
  },
  {
    action: "check_in.manual",
    run: async () => {
      const { checkIn } = await import("@/features/checkin/service");
      const { id } = await registration();
      expectOk(
        await checkIn(db, {
          eventId,
          registrationId: id,
          eventDayId: dayId,
          override: false,
          method: "manual",
          actor: owner(),
          at: NOW,
          clientUuid: v7(),
          now: NOW,
        }),
      );
    },
  },
  {
    action: "check_in.walk_in",
    run: async () => {
      const { registerWalkIn } = await import("@/features/checkin/walk-in");
      const input = {
        eventId,
        eventDayId: dayId,
        override: false,
        clientUuid: v7(),
        firstName: "Sidi",
        lastName: "Ould Cheikh",
        phone: "+22236998877",
        answers: {},
      };
      expectOk(await registerWalkIn(db, { input, actor: owner(), now: NOW }));
    },
  },
  {
    action: "account.admin_promoted",
    run: async () => {
      const { changeUserAdministration } = await import("@/lib/authz/suspension");
      const target = await createUser(db);
      await changeUserAdministration(db, adminId, target.id, "grant_admin", "Nouvel agent");
    },
  },
  {
    action: "account.suspended",
    run: async () => {
      const { changeUserAdministration } = await import("@/lib/authz/suspension");
      const target = await createUser(db);
      await changeUserAdministration(db, adminId, target.id, "suspend", "Abus répétés");
    },
  },
  {
    action: "organizer.approved",
    run: async () => {
      asAdmin();
      const { decideOrganizerAction } = await import("@/features/organizers/review-actions");
      const pending = await createOrganizer(db, { status: "pending" });
      expectOk(
        await decideOrganizerAction(
          { organizerId: pending.id, decision: "approve", reason: "Documents conformes" },
          "fr",
        ),
      );
    },
  },
  {
    action: "event.returned",
    run: async () => {
      asAdmin();
      const { decideEventAction } = await import("@/features/events/moderation-actions");
      const submitted = await createEvent(db, { organizerId, status: "submitted" });
      expectOk(
        await decideEventAction(
          { eventId: submitted.id, decision: "return", reason: "Ajoutez le programme" },
          "fr",
        ),
      );
    },
  },
  {
    action: "claim.rejected",
    run: async () => {
      asAdmin();
      const { decideClaimAction } = await import("@/features/claims/review-actions");
      const seeded = await createEvent(db, { createdBy: adminId, organizerId: null });
      const [claim] = await db
        .insert(eventClaims)
        .values({
          eventId: seeded.id,
          organizerId,
          message: "C'est notre soirée",
          submittedBy: ownerId,
        })
        .returning({ id: eventClaims.id });
      expectOk(
        await decideClaimAction(
          { claimId: claim?.id, decision: "reject", reason: "Aucun lien avec l'événement" },
          "fr",
        ),
      );
    },
  },
  {
    action: "option_request.quoted",
    run: async () => {
      const service = await import("@/features/options/service");
      const requested = await service.requestOption(db, {
        eventId,
        option: "custom_card",
        note: null,
        actor: { userId: ownerId, role: "organizer" },
      });
      if (!requested.ok) throw new Error(requested.code);
      expectOk(
        await service.sendQuote(db, {
          requestId: requested.value.requestId,
          amount: 1_500_000,
          currency: "MRU",
          validUntil: "2026-12-01",
          note: null,
          actor: { userId: adminId, role: "admin" },
          now: NOW,
        }),
      );
    },
  },
  {
    action: "option_request.activated",
    run: async () => {
      const service = await import("@/features/options/service");
      const admin = { userId: adminId, role: "admin" as const };
      const organizer = { userId: ownerId, role: "organizer" as const };
      const other = await createEvent(db, { organizerId, createdBy: ownerId, status: "published" });
      const requested = await service.requestOption(db, {
        eventId: other.id,
        option: "qr_scan",
        note: null,
        actor: organizer,
      });
      if (!requested.ok) throw new Error(requested.code);
      const { requestId } = requested.value;
      const steps = [
        () =>
          service.sendQuote(db, {
            requestId,
            amount: 1_500_000,
            currency: "MRU",
            validUntil: "2026-12-01",
            note: null,
            actor: admin,
            now: NOW,
          }),
        () =>
          service.respondToQuote(db, {
            requestId,
            eventId: other.id,
            decision: "accept",
            actor: organizer,
            now: NOW,
          }),
        () =>
          service.recordPayment(db, {
            requestId,
            paymentDate: "2026-11-19",
            method: "Virement",
            invoiceNumber: "HEC-2026-0012",
            invoice: null,
            activate: false,
            actor: admin,
            now: NOW,
          }),
        () => service.activateOption(db, { requestId, actor: admin, now: NOW }),
      ];
      for (const step of steps) expectOk(await step());
    },
  },
  {
    action: "card_template.approved",
    run: async () => {
      const review = await import("@/features/cards/review-service");
      const [template] = await db
        .insert(cardTemplates)
        .values({ kind: "custom", organizerId, name: "Custom", config: DEFAULT_CARD_DESIGN })
        .returning({ id: cardTemplates.id });
      const target = { eventId, templateId: template?.id ?? "" };
      const { reviewId } = await review.sendCardTemplateForReview(db, target, adminId);
      await review.decideCardTemplate(db, { eventId, reviewId, decision: "approve" }, ownerId);
    },
  },
  {
    action: "scan_agent.invited",
    run: async () => {
      asOwner();
      const { inviteScanAgent } = await import("@/features/scan/staff");
      const email = "agent@example.test";
      expectOk(await inviteScanAgent(db, { eventId, email, actor: owner(), locale: "fr" }));
    },
  },
  {
    action: "scan_agent.revoked",
    run: async () => {
      asOwner();
      const { inviteScanAgent, revokeScanAgent } = await import("@/features/scan/staff");
      const email = "agent@example.test";
      const invited = await inviteScanAgent(db, { eventId, email, actor: owner(), locale: "fr" });
      if (!invited.ok) throw new Error(invited.code);
      expectOk(await revokeScanAgent(db, { eventId, staffId: invited.value.id, actor: owner() }));
    },
  },
  {
    action: "data_request.started",
    run: async () => {
      asAdmin();
      const { startDataRequestAction } = await import("@/features/privacy/admin-actions");
      const [request] = await db
        .insert(dataRequests)
        .values({ userId: ownerId, kind: "access", dueAt: new Date("2026-12-21T10:00Z") })
        .returning({ id: dataRequests.id });
      expectOk(await startDataRequestAction({ requestId: request?.id }, "fr"));
    },
  },
  {
    action: "organizer_document.viewed",
    run: async () => {
      asAdmin();
      const { GET } = await import("@/app/api/private-documents/[id]/route");
      const [document] = await db
        .insert(organizerDocuments)
        .values({
          organizerId,
          assetPublicId: "dev/private_document/statutes",
          format: "pdf",
          uploadedBy: ownerId,
        })
        .returning({ id: organizerDocuments.id });
      const id = document?.id ?? "";
      const response = await GET(new Request(`http://localhost/api/private-documents/${id}`), {
        params: Promise.resolve({ id }),
      });
      expect(response.status).toBe(307);
    },
  },
];

describe("every sensitive action is written to the log", () => {
  test.each(CASES)("$action", async ({ action, run }) => {
    Object.assign(state, { userId: "", role: "user" });
    await run();
    const rows = await db
      .select({ actorId: auditLog.actorId })
      .from(auditLog)
      .where(eq(auditLog.action, action));
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[0]?.actorId).toMatch(/^[0-9a-f-]{36}$/);
    // Searchable: each sensitive action belongs to a family of the log's filter.
    expect(familyOf(action)).not.toBeNull();
  });
});
