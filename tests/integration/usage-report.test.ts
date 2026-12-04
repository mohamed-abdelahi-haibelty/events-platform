import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { createTestDatabase } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { emailDailyUsage, emailOutbox } from "@/db/schema/email";

vi.mock("server-only", () => ({}));
vi.stubEnv("APP_ENV", "test");
// No provider credentials in tests: only the app's own email counter is readable.
for (const name of [
  "NEON_API_KEY",
  "SENTRY_MANAGEMENT_TOKEN",
  "POSTHOG_PERSONAL_API_KEY",
  "CLOUDINARY_API_SECRET",
])
  vi.stubEnv(name, "");
const fetchSpy = vi.spyOn(globalThis, "fetch");
const database = createTestDatabase(inject("databaseName"));
vi.mock("@/db", () => ({
  get db() {
    return database.db;
  },
}));
const { sendUsageReport } = await import("@/lib/usage/report");
const { renderEmail } = await import("@/lib/email/templates");

beforeEach(() => database.reset());
afterAll(() => database.close());

const monday = new Date("2026-11-23T08:00:00Z");

describe("weekly usage report", () => {
  test("is only prepared on Mondays", async () => {
    await createUser(database.db, { role: "admin" });
    const tuesday = new Date("2026-11-24T08:00:00Z");
    expect(await sendUsageReport(database.db, tuesday)).toEqual({ skipped: 1 });
    expect(await database.db.select().from(emailOutbox)).toEqual([]);
  });

  test("sends each active administrator one report per week with 70% warnings first", async () => {
    const admin = await createUser(database.db, { role: "admin", locale: "ar" });
    await createUser(database.db, { role: "admin", banned: true });
    await createUser(database.db);
    await database.db.insert(emailDailyUsage).values([
      { day: "2026-10-31", sentCount: 900 },
      { day: "2026-11-02", sentCount: 35_000 },
      { day: "2026-11-23", sentCount: 75 },
    ]);

    expect(await sendUsageReport(database.db, monday)).toEqual({
      queued: 1,
      warnings: 1,
      unavailable: 5,
    });
    const [email] = await database.db.select().from(emailOutbox);
    expect(email).toMatchObject({ toAddress: admin.email, template: "usage-report", locale: "ar" });
    const payload = email?.payload as { week: string; rows: { metric: string; status: string }[] };
    expect(payload.week).toBe("2026-W48");
    // Resend Pro: 50,000 emails a month and no daily cap.
    expect(payload.rows[0]).toEqual(
      expect.objectContaining({
        metric: "resendMonthly",
        used: 35_075,
        percent: 70,
        status: "warning",
      }),
    );
    expect(payload.rows.slice(1).every((row) => row.status === "unavailable")).toBe(true);
    // Unconfigured providers are never called.
    expect(fetchSpy).not.toHaveBeenCalled();

    // Later the same week nothing more is queued; the next Monday it is.
    expect(await sendUsageReport(database.db, new Date("2026-11-23T20:00:00Z"))).toMatchObject({
      queued: 0,
    });
    expect(await sendUsageReport(database.db, new Date("2026-11-30T08:00:00Z"))).toMatchObject({
      queued: 1,
    });
    const weeks = await database.db.select({ key: emailOutbox.dedupeKey }).from(emailOutbox);
    expect(weeks.map(({ key }) => key.split(":").pop()).sort()).toEqual(["2026-W48", "2026-W49"]);
  });

  test("renders in every locale with the flagged services", async () => {
    await createUser(database.db, { role: "admin" });
    await database.db.insert(emailDailyUsage).values({ day: "2026-11-23", sentCount: 40_000 });
    await sendUsageReport(database.db, monday);
    const [email] = await database.db.select().from(emailOutbox);
    for (const locale of ["fr", "ar", "en"] as const) {
      const rendered = await renderEmail("usage-report", email?.payload as never, locale);
      expect(rendered.subject).toContain("2026-W48");
      expect(rendered.text).toMatch(/Resend/);
    }
  });
});
