import { describe, expect, test } from "vitest";

import {
  anonymiseSnapshot,
  isTombstoneEmail,
  planAccountErasure,
  tombstoneEmail,
  type ErasureInput,
} from "./erasure";

const now = new Date("2026-11-22T10:00:00Z");
const userId = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";

const profile = {
  first_name: "Aminata",
  last_name: "Sow",
  email: "aminata@example.test",
  phone: "+22236001122",
  city: "0193a1b2-c3d4-7e5f-8a9b-000000000001",
  birth_date: "1999-04-02",
};

function input(overrides: Partial<ErasureInput> = {}): ErasureInput {
  return {
    userId,
    email: "aminata@example.test",
    registrations: [
      // Past, attended: kept for the statistics, identity removed.
      {
        id: "r-past",
        status: "confirmed",
        eventEndsAt: new Date("2026-10-01T18:00:00Z"),
        checkedIn: true,
        sharedProfile: profile,
      },
      // Upcoming: cancelled (place released), identity removed.
      {
        id: "r-future",
        status: "confirmed",
        eventEndsAt: new Date("2026-12-10T18:00:00Z"),
        checkedIn: false,
        sharedProfile: { first_name: "Aminata", last_name: "Sow" },
      },
      // Already cancelled: nothing to release, identity removed.
      {
        id: "r-cancelled",
        status: "cancelled",
        eventEndsAt: new Date("2026-12-12T18:00:00Z"),
        checkedIn: false,
        sharedProfile: { first_name: "Aminata", last_name: "Sow", phone: "+22236001122" },
      },
    ],
    interestCount: 3,
    ownedOrganizers: [],
    ...overrides,
  };
}

describe("planAccountErasure", () => {
  test("anonymises the user row behind a tombstone and keeps its id", () => {
    const plan = planAccountErasure(input(), now);
    expect(plan.user).toEqual({
      id: userId,
      email: tombstoneEmail(userId),
      removed: ["name", "email", "first_name", "last_name", "birth_date", "phone", "city", "image"],
    });
  });

  test("deletes interests, sessions and per-account settings", () => {
    const plan = planAccountErasure(input(), now);
    expect(plan.delete).toEqual([
      "sessions",
      "auth_accounts",
      "verifications",
      "interests",
      "notifications",
      "push_subscriptions",
      "notification_preferences",
      "queued_email",
    ]);
    expect(plan.interestCount).toBe(3);
  });

  test("cancels upcoming registrations and keeps past ones", () => {
    const plan = planAccountErasure(input(), now);
    expect(plan.cancel).toEqual(["r-future"]);
    expect(plan.keep.registrations).toEqual(["r-past", "r-cancelled"]);
  });

  test("removes identity from every snapshot, past and cancelled included", () => {
    const plan = planAccountErasure(input(), now);
    expect(plan.anonymiseSnapshots).toEqual([
      { id: "r-past", sharedProfile: { first_name: "", last_name: "", city: profile.city } },
      { id: "r-future", sharedProfile: { first_name: "", last_name: "" } },
      { id: "r-cancelled", sharedProfile: { first_name: "", last_name: "" } },
    ]);
  });

  test("keeps check-ins and audit references as ids", () => {
    const plan = planAccountErasure(input(), now);
    expect(plan.keep.checkInsOf).toEqual(["r-past"]);
    expect(plan.keep.auditActorId).toBe(userId);
  });

  test("an ongoing event the person attended is kept; one not attended is cancelled", () => {
    const ongoing = new Date("2026-11-22T18:00:00Z");
    const plan = planAccountErasure(
      input({
        registrations: [
          {
            id: "here",
            status: "confirmed",
            eventEndsAt: ongoing,
            checkedIn: true,
            sharedProfile: profile,
          },
          {
            id: "absent",
            status: "confirmed",
            eventEndsAt: ongoing,
            checkedIn: false,
            sharedProfile: profile,
          },
        ],
      }),
      now,
    );
    expect(plan.cancel).toEqual(["absent"]);
    expect(plan.keep.registrations).toEqual(["here"]);
  });

  test("an organizer with upcoming events needs manual handling; one without does not", () => {
    const busy = planAccountErasure(
      input({
        ownedOrganizers: [
          { id: "o-1", upcomingEvents: 0 },
          { id: "o-2", upcomingEvents: 2 },
        ],
      }),
      now,
    );
    expect(busy.manualReview).toBe(true);
    expect(busy.keep.organizers).toEqual(["o-1", "o-2"]);
    const quiet = planAccountErasure(
      input({ ownedOrganizers: [{ id: "o-1", upcomingEvents: 0 }] }),
      now,
    );
    expect(quiet.manualReview).toBe(false);
    expect(planAccountErasure(input(), now).manualReview).toBe(false);
  });

  test("an account already erased plans no email and no snapshot work (idempotent)", () => {
    const plan = planAccountErasure(
      input({
        email: tombstoneEmail(userId),
        interestCount: 0,
        registrations: [
          {
            id: "r-past",
            status: "confirmed",
            eventEndsAt: new Date("2026-10-01T18:00:00Z"),
            checkedIn: true,
            sharedProfile: { first_name: "", last_name: "", city: profile.city },
          },
        ],
      }),
      now,
    );
    expect(plan.alreadyErased).toBe(true);
    expect(plan.anonymiseSnapshots).toEqual([]);
    expect(plan.cancel).toEqual([]);
  });
});

describe("snapshot and tombstone helpers", () => {
  test("only the city survives anonymisation", () => {
    expect(anonymiseSnapshot(profile)).toEqual({
      first_name: "",
      last_name: "",
      city: profile.city,
    });
    expect(anonymiseSnapshot({ first_name: "A", last_name: "B" })).toEqual({
      first_name: "",
      last_name: "",
    });
  });

  test("a tombstone address is recognisable and never deliverable", () => {
    const email = tombstoneEmail(userId);
    expect(email.endsWith(".invalid")).toBe(true);
    expect(isTombstoneEmail(email)).toBe(true);
    expect(isTombstoneEmail("aminata@example.test")).toBe(false);
  });
});
