import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";

import { chromium, expect } from "@playwright/test";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { session, user } from "../../src/db/schema/auth";
import { eventDays, events } from "../../src/db/schema/events";
import { registrations } from "../../src/db/schema/registrations";
import { connectAuditDatabase } from "./database";

const rushSlug = "launch-audit-event-1";
const scannerSlug = "launch-audit-event-2";
const cookieName = "__Host-hec.session_token";

async function verifyPreview(url: URL) {
  if (url.protocol !== "https:" || !url.hostname.endsWith(".vercel.app") || url.pathname !== "/")
    throw new Error("Set BASE_URL to the isolated Vercel preview URL.");
  const response = await fetch(new URL("/api/health?db=1", url), { redirect: "error" });
  const ready = z.object({ database: z.literal("ok") }).safeParse(await response.json());
  if (!response.ok || !ready.success || !response.headers.get("x-robots-tag")?.includes("noindex"))
    throw new Error("Preview readiness and noindex are required.");
  const page = await fetch(new URL(`/fr/evenements/${rushSlug}`, url), { redirect: "error" });
  if (!page.ok || !(await page.text()).includes("Événement de mesure"))
    throw new Error("The preview does not serve the synthetic catalogue.");
}

function buildSession(userId: string, secret: string) {
  const token = randomBytes(32).toString("base64url");
  // Match the installed Better Auth signed session-token cookie format.
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  return {
    row: { id: randomUUID(), token, userId, expiresAt: new Date(Date.now() + 3_600_000) },
    cookie: encodeURIComponent(`${token}.${signature}`),
  };
}

async function captureRegistration(url: URL, cookie: string) {
  const path = `/fr/evenements/${rushSlug}/inscription`;
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      serviceWorkers: "block",
      extraHTTPHeaders: { dnt: "1" },
    });
    await context.addCookies([
      { name: cookieName, value: cookie, url: url.origin, secure: true, httpOnly: true },
    ]);
    const page = await context.newPage();
    // Observe the normal registration submission. Abort this sample so the fixture
    // never takes one of the 300 places before the timed rush.
    await page.route(`**${path}`, async (route) => {
      if (route.request().method() === "POST" && route.request().headers()["next-action"])
        await route.abort();
      else await route.continue();
    });
    await page.goto(new URL(path, url).href);
    const submit = page.getByRole("button", { name: "S’inscrire", exact: true });
    await expect(submit).toBeDisabled();
    await page.locator("[data-consent]").getByRole("checkbox").click();
    await expect(submit).toBeEnabled();
    const requestPromise = page.waitForRequest(
      (request) => request.method() === "POST" && Boolean(request.headers()["next-action"]),
    );
    await submit.click();
    const request = await requestPromise;
    const { "next-action": action, "content-type": contentType } = request.headers();
    const body = request.postData();
    if (!action || !contentType || !body) throw new Error("Missing registration action request.");
    return { path, action, contentType, body };
  } finally {
    await browser.close();
  }
}

async function main() {
  const base = new URL(z.url().parse(process.env.BASE_URL));
  const secret = z.string().min(32).parse(process.env.BETTER_AUTH_SECRET);
  const destination = z.string().min(1).parse(process.env.LOAD_FIXTURES);
  await verifyPreview(base);
  const { db, pool } = connectAuditDatabase();
  try {
    const [scan] = await db
      .select({ eventId: events.id, dayId: eventDays.id })
      .from(events)
      .innerJoin(eventDays, eq(eventDays.eventId, events.id))
      .where(eq(events.slug, scannerSlug))
      .limit(1);
    if (!scan) throw new Error("Run the synthetic seed first.");
    const people = await db
      .select({ id: registrations.id })
      .from(registrations)
      .where(and(eq(registrations.eventId, scan.eventId), eq(registrations.status, "confirmed")))
      .orderBy(registrations.id)
      .limit(2_001);
    if (people.length !== 2_000) throw new Error("Expected 2,000 confirmed scanner fixtures.");
    const emails = [0, ...Array.from({ length: 500 }, (_, index) => index + 1), 2005].map(
      (index) => `launch-audit-${index}@example.test`,
    );
    const accounts = await db
      .select({ id: user.id, email: user.email })
      .from(user)
      .where(inArray(user.email, emails));
    const byEmail = new Map(accounts.map((account) => [account.email, account.id]));
    const sessions = emails.map((email) =>
      buildSession(z.uuid().parse(byEmail.get(email)), secret),
    );
    const [organizer, ...remaining] = sessions;
    const sample = remaining.pop();
    if (!organizer || !sample) throw new Error("Missing audit fixture accounts.");
    const participants = remaining;
    await db
      .insert(session)
      .values([...participants.map(({ row }) => row), organizer.row, sample.row]);
    const action = await captureRegistration(base, sample.cookie);
    await db.delete(session).where(eq(session.id, sample.row.id));
    await writeFile(
      destination,
      JSON.stringify({
        base: base.origin,
        cookieName,
        action,
        participants: participants.map(({ cookie }) => cookie),
        scan: {
          ...scan,
          registrations: people.map(({ id }) => id),
          organizerCookie: organizer.cookie,
        },
      }),
      { mode: 0o600, flag: "wx" },
    );
    console.info("Prepared 500 participants, five scanner streams, and one organizer.");
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  // Playwright and driver errors can contain the private fixture cookie or token.
  console.error("Preview fixture preparation failed. Check readiness, seed and authentication.");
  process.exitCode = 1;
});
