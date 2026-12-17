import { describe, expect, test } from "vitest";

import { ORGANIZER } from "@/lib/config";

import { renderEmail } from ".";

const payload = { code: "482913", expiresInMinutes: 10 };

describe("verification-code email", () => {
  test("renders in French, left to right, with the grouped code and a plain-text part", async () => {
    const email = await renderEmail("verification-code", payload, "fr");
    expect(email.subject).toBe("482 913 est votre code Events.mr");
    expect(email.html).toMatch(
      /<html[^>]*lang="fr"[^>]*dir="ltr"|<html[^>]*dir="ltr"[^>]*lang="fr"/,
    );
    expect(email.html).toContain("Votre code de connexion");
    expect(email.html).toContain("Valable 10 minutes. Ne le partagez avec personne.");
    expect(email.html).toMatch(/dir="ltr"[^>]*>482\u00a0913</);
    expect(email.html).toContain("http://localhost:3000/fr/confidentialite");
    expect(email.html).toContain("http://localhost:3000/email/logo.png");
    expect(email.text).toContain("482 913");
    expect(email.text).toContain("Ignorez simplement cet e-mail");
    expect(email.text).not.toMatch(/<[a-z]/i);
  });

  test("renders in Arabic, right to left, keeping the code and digits left to right", async () => {
    const email = await renderEmail("verification-code", payload, "ar");
    expect(email.subject).toBe("\u2066482 913\u2069 هو رمز دخولك إلى Events.mr");
    expect(email.html).toMatch(/<html[^>]*dir="rtl"/);
    expect(email.html).toMatch(/<html[^>]*lang="ar"/);
    expect(email.html).toMatch(/<body[^>]*dir="rtl"/);
    expect(email.html).toMatch(/<body[^>]*lang="ar"/);
    // Only the code itself is left to right.
    expect(email.html.match(/dir="ltr"/g)).toHaveLength(1);
    expect(email.html).toContain("10 دقائق");
    expect(email.html).not.toMatch(/[٠-٩]/);
    expect(email.html).toMatch(/dir="ltr"[^>]*>482\u00a0913</);
    expect(email.html).toContain("text-align:right");
    expect(email.html).toContain("http://localhost:3000/ar/privacy");
    expect(email.text).toContain("482 913");
  });

  test("renders in English", async () => {
    const email = await renderEmail("verification-code", payload, "en");
    expect(email.subject).toBe("482 913 is your Events.mr code");
    expect(email.html).toMatch(/<html[^>]*lang="en"/);
    expect(email.html).toMatch(/<body[^>]*lang="en"/);
    expect(email.html).toContain("Valid for 10 minutes. Don’t share it with anyone.");
    expect(email.text).toContain("Manage my reminders");
  });

  test("refuses a payload that does not match the template", async () => {
    await expect(renderEmail("verification-code", { code: "12ab" }, "fr")).rejects.toThrow();
  });

  test("shows the request time and expiry without exposing the recipient", async () => {
    const email = await renderEmail("verification-code", payload, "fr", {
      recipient: "sara.private@example.test",
      requestedAt: new Date("2026-11-13T21:04:00Z"),
    });
    expect(email.text.startsWith("482 913\n")).toBe(true);
    expect(email.html).toContain("21:14");
    expect(email.html).toContain("21:04");
    expect(email.html).toContain("s•••@example.test");
    expect(email.html).not.toContain("sara.private");
    expect(email.text).not.toContain("sara.private");
    expect(Buffer.byteLength(email.html)).toBeLessThan(90_000);
    const arabic = await renderEmail("verification-code", payload, "ar", {
      recipient: "sara.private@example.test",
      requestedAt: new Date("2026-11-13T21:04:00Z"),
    });
    expect(arabic.html).toContain("21:14");
    expect(arabic.html).not.toMatch(/[٠-٩]/);
  });
});

describe("organizer-application-received email", () => {
  test.each([
    [
      "fr",
      "Demande d’organisateur reçue : Comedy Pod",
      "http://localhost:3000/fr/profil/organisateur",
    ],
    ["ar", "تم استلام طلب المنظّم: Comedy Pod", "http://localhost:3000/ar/profile/organizer"],
    [
      "en",
      "Organizer application received: Comedy Pod",
      "http://localhost:3000/en/profile/organizer",
    ],
  ] as const)(
    "renders in %s with a link to the application status",
    async (locale, subject, link) => {
      const email = await renderEmail(
        "organizer-application-received",
        { organizationName: "Comedy Pod" },
        locale,
      );
      expect(email.subject).toBe(subject);
      expect(email.html).toContain(link);
      expect(email.html).toMatch(new RegExp(`<html[^>]*dir="${locale === "ar" ? "rtl" : "ltr"}"`));
      expect(email.text).toContain("Comedy Pod");
      // The usual answer time promised on the request page.
      expect(email.text).toContain(String(ORGANIZER.reviewHours));
    },
  );

  test("refuses a payload without the organisation name", async () => {
    await expect(renderEmail("organizer-application-received", {}, "fr")).rejects.toThrow();
  });
});

describe("organizer decision emails", () => {
  test.each([
    [
      "fr",
      "Votre compte organisateur est vérifié : Comedy Pod",
      "http://localhost:3000/fr/organizer",
    ],
    ["ar", "تم التحقق من حساب المنظّم: Comedy Pod", "http://localhost:3000/ar/organizer"],
    ["en", "Your organizer account is verified: Comedy Pod", "http://localhost:3000/en/organizer"],
  ] as const)(
    "approval renders in %s with a link to the workspace",
    async (locale, subject, link) => {
      const email = await renderEmail(
        "organizer-approved",
        { organizationName: "Comedy Pod" },
        locale,
      );
      expect(email.subject).toBe(subject);
      expect(email.html).toContain(link);
      expect(email.html).toMatch(new RegExp(`<html[^>]*dir="${locale === "ar" ? "rtl" : "ltr"}"`));
    },
  );

  test.each([
    ["fr", "http://localhost:3000/fr/devenir-organisateur"],
    ["ar", "http://localhost:3000/ar/become-organizer"],
    ["en", "http://localhost:3000/en/become-organizer"],
  ] as const)(
    "refusal renders in %s with the reason and a link to correct the application",
    async (locale, link) => {
      const reason = "Justificatif illisible <merci> de renvoyer le registre.";
      const email = await renderEmail(
        "organizer-rejected",
        { organizationName: "Comedy Pod", reason },
        locale,
      );
      expect(email.subject).toContain("Comedy Pod");
      expect(email.html).toContain(link);
      // The reason is shown as written, escaped.
      expect(email.html).toContain("Justificatif illisible &lt;merci&gt; de renvoyer le registre.");
      expect(email.text).toContain("Justificatif illisible <merci> de renvoyer le registre.");
    },
  );

  test("a refusal needs its reason", async () => {
    await expect(
      renderEmail("organizer-rejected", { organizationName: "Comedy Pod" }, "fr"),
    ).rejects.toThrow();
  });
});

describe("event moderation emails", () => {
  const share = {
    whatsapp: "https://wa.me/?text=English+Night",
    facebook: "https://www.facebook.com/sharer/sharer.php?u=x",
    telegram: "https://t.me/share/url?url=x",
    x: "https://x.com/intent/post?text=x",
  };
  test.each(["fr", "ar", "en"] as const)(
    "publication renders in %s with the public link and share links",
    async (locale) => {
      const eventUrl = `http://localhost:3000/${locale}/events/english-night-a1b2c3d4`;
      const email = await renderEmail(
        "event-published",
        { eventTitle: "English Night", eventUrl, share },
        locale,
      );
      expect(email.subject).toContain("English Night");
      expect(email.html).toContain(eventUrl);
      expect(email.html).toContain("https://wa.me/?text=English+Night");
      expect(email.html).toMatch(new RegExp(`<html[^>]*dir="${locale === "ar" ? "rtl" : "ltr"}"`));
    },
  );

  test.each(["fr", "ar", "en"] as const)(
    "a return renders in %s with the reason and a link to the event editor",
    async (locale) => {
      const eventId = "0196f1e4-7a7b-7c3d-8e9f-a0b1c2d3e4f5";
      const email = await renderEmail(
        "event-returned",
        { eventId, eventTitle: "English Night", reason: "Adresse <introuvable>." },
        locale,
      );
      expect(email.subject).toContain("English Night");
      expect(email.html).toContain(`http://localhost:3000/${locale}/organizer/events/${eventId}`);
      expect(email.html).toContain("Adresse &lt;introuvable&gt;.");
    },
  );

  test("a return needs its reason; a publication needs its link", async () => {
    await expect(
      renderEmail("event-returned", { eventId: "x", eventTitle: "English Night" }, "fr"),
    ).rejects.toThrow();
    await expect(
      renderEmail("event-published", { eventTitle: "English Night", share }, "fr"),
    ).rejects.toThrow();
  });
});

describe("event claim emails", () => {
  test.each(["fr", "ar", "en"] as const)(
    "receipt renders in %s and says when the organizer account is verified first",
    async (locale) => {
      const payload = {
        eventTitle: "Soirée au théâtre",
        eventSlug: "soiree-au-theatre",
        organizationName: "Riyadh Stage Co.",
      };
      const ready = await renderEmail(
        "claim-received",
        { ...payload, organizerApproved: true },
        locale,
      );
      const waiting = await renderEmail(
        "claim-received",
        { ...payload, organizerApproved: false },
        locale,
      );
      expect(ready.subject).toContain("Soirée au théâtre");
      expect(ready.text).not.toEqual(waiting.text);
      // The button opens the claim itself, not the organizer request.
      const claim = locale === "fr" ? "/fr/revendiquer" : `/${locale}/claim`;
      expect(ready.html).toContain(`http://localhost:3000${claim}?event=soiree-au-theatre`);
      expect(ready.html).not.toMatch(/profile\/organizer|profil\/organisateur/);
      expect(ready.html).toMatch(new RegExp(`<html[^>]*dir="${locale === "ar" ? "rtl" : "ltr"}"`));
    },
  );

  test.each(["fr", "ar", "en"] as const)(
    "approval renders in %s with a link to the event in the organizer workspace",
    async (locale) => {
      const eventId = "0196f1e4-7a7b-7c3d-8e9f-a0b1c2d3e4f5";
      const email = await renderEmail(
        "claim-approved",
        { eventId, eventTitle: "Soirée au théâtre" },
        locale,
      );
      expect(email.subject).toContain("Soirée au théâtre");
      expect(email.html).toContain(`http://localhost:3000/${locale}/organizer/events/${eventId}`);
    },
  );

  test.each(["fr", "ar", "en"] as const)(
    "an option request tells administrators in %s who to call, on which number",
    async (locale) => {
      const requestId = "0196f1e4-7a7b-7c3d-8e9f-a0b1c2d3e4f5";
      const email = await renderEmail(
        "option-requested",
        {
          requestId,
          eventTitle: "Soirée au théâtre",
          organizerName: "Comedy <Pod>",
          options: ["qr_scan", "custom_card"],
          phone: "+22236000001",
        },
        locale,
      );
      expect(email.subject).toContain("Comedy <Pod>");
      expect(email.html).toContain("Comedy &lt;Pod&gt;");
      expect(email.text).toContain("+22236000001");
      expect(email.html).toContain(`http://localhost:3000/${locale}/admin/options/${requestId}`);
      expect(email.html).toMatch(new RegExp(`<html[^>]*dir="${locale === "ar" ? "rtl" : "ltr"}"`));
      const noPhone = await renderEmail(
        "option-requested",
        {
          requestId,
          eventTitle: "Soirée",
          organizerName: "Comedy Pod",
          options: ["qr_scan"],
          phone: null,
        },
        locale,
      );
      expect(noPhone.text).not.toContain("+222");
    },
  );

  test.each(["fr", "ar", "en"] as const)(
    "an option reminder renders in %s, worded for its moment, and leads to the options",
    async (locale) => {
      const eventId = "0196f1e4-7a7b-7c3d-8e9f-a0b1c2d3e4f5";
      const subjects = new Set<string>();
      for (const kind of ["early", "late", "crowd"] as const) {
        const email = await renderEmail(
          "option-reminder",
          { eventId, eventTitle: "Soirée <théâtre>", kind, days: 3, registered: 80 },
          locale,
        );
        subjects.add(email.subject);
        expect(email.subject).toContain("Soirée <théâtre>");
        expect(email.html).toContain("Soirée &lt;théâtre&gt;");
        expect(email.html).toContain(
          `http://localhost:3000/${locale}/organizer/events/${eventId}/options?from=reminder`,
        );
      }
      expect(subjects.size).toBe(3);
    },
  );

  test.each(["fr", "ar", "en"] as const)(
    "an option activation renders in %s, worded for each option",
    async (locale) => {
      const eventId = "0196f1e4-7a7b-7c3d-8e9f-a0b1c2d3e4f5";
      const qr = await renderEmail(
        "option-activated",
        { eventId, eventTitle: "Soirée au théâtre", option: "qr_scan" },
        locale,
      );
      const card = await renderEmail(
        "option-activated",
        { eventId, eventTitle: "Soirée au théâtre", option: "custom_card" },
        locale,
      );
      expect(qr.subject).toContain("Soirée au théâtre");
      expect(qr.text).not.toEqual(card.text);
      // The next task, not the options page.
      expect(qr.html).toContain(
        `http://localhost:3000/${locale}/organizer/events/${eventId}/scan-agents`,
      );
      expect(card.html).toContain(
        `http://localhost:3000/${locale}/organizer/events/${eventId}/card`,
      );
    },
  );

  test.each(["fr", "ar", "en"] as const)(
    "the report-ready email renders in %s with the headline numbers and the link",
    async (locale) => {
      const eventId = "0196f1e4-7a7b-7c3d-8e9f-a0b1c2d3e4f5";
      const paid = await renderEmail(
        "report-ready",
        { eventId, eventTitle: "Salon des écoles", registered: 40, present: 30 },
        locale,
      );
      const free = await renderEmail(
        "report-ready",
        { eventId, eventTitle: "Salon des écoles", registered: 40, present: null },
        locale,
      );
      expect(paid.subject).toContain("Salon des écoles");
      expect(paid.text).toContain("40");
      expect(paid.text).toContain("30");
      expect(paid.text).toContain("75");
      expect(free.text).not.toContain("75");
      expect(paid.html).toContain(
        `http://localhost:3000/${locale}/organizer/events/${eventId}/report`,
      );
    },
  );

  test.each(["fr", "ar", "en"] as const)(
    "the sponsor inquiry renders in %s with the sponsor's details, reply-to and inbox link",
    async (locale) => {
      const eventId = "0196f1e4-7a7b-7c3d-8e9f-a0b1c2d3e4f5";
      const inquiryId = "0196f1e4-7a7b-7c3d-8e9f-a0b1c2d3e4f6";
      const inquiry = {
        inboxEventId: eventId,
        inquiryId,
        eventTitle: "Salon des écoles",
        name: "Aminata Diallo",
        company: "Nour Télécom",
        email: "aminata@nour.example",
        phone: "+22222123456",
        message: "Ligne un\nVoir https://nour.example <b>ici</b>",
      };
      const rendered = await renderEmail("sponsor-inquiry", inquiry, locale);
      expect(rendered.replyTo).toBe("aminata@nour.example");
      expect(rendered.subject).toContain("Salon des écoles");
      expect(rendered.text).toContain("Nour Télécom");
      expect(rendered.text).toContain("+22222123456");
      expect(rendered.html).toContain("&lt;b&gt;ici&lt;/b&gt;");
      expect(rendered.html).toContain(
        `http://localhost:3000/${locale}/organizer/events/${eventId}/sponsors/${inquiryId}`,
      );
      const seeded = await renderEmail(
        "sponsor-inquiry",
        { ...inquiry, inboxEventId: null, phone: null },
        locale,
      );
      expect(seeded.html).not.toContain("/organizer/events/");
      const ack = await renderEmail(
        "sponsor-inquiry-received",
        { eventTitle: "Salon des écoles" },
        locale,
      );
      expect(ack.subject).toContain("Salon des écoles");
      expect(ack.replyTo).toBeUndefined();
    },
  );

  test.each(["fr", "ar", "en"] as const)(
    "refusal renders in %s with the reason, or the superseded explanation",
    async (locale) => {
      const refused = await renderEmail(
        "claim-rejected",
        { eventTitle: "Soirée au théâtre", reason: "Aucun lien <vérifiable>." },
        locale,
      );
      expect(refused.html).toContain("Aucun lien &lt;vérifiable&gt;.");
      const superseded = await renderEmail(
        "claim-rejected",
        { eventTitle: "Soirée au théâtre", reason: null },
        locale,
      );
      expect(superseded.subject).toContain("Soirée au théâtre");
      expect(superseded.text).not.toContain("vérifiable");
    },
  );
});

describe("admin-daily-summary email", () => {
  test.each(["fr", "ar", "en"] as const)(
    "renders in %s with each queue's count and link",
    async (locale) => {
      const email = await renderEmail(
        "admin-daily-summary",
        { queues: [{ key: "organizers", count: 3 }] },
        locale,
      );
      expect(email.subject).toContain("3");
      expect(email.html).toContain(`http://localhost:3000/${locale}/admin/organizers`);
      expect(email.html).toContain(`http://localhost:3000/${locale}/admin"`);
    },
  );

  test("lists new support requests and due follow-ups, linking to the support pipeline", async () => {
    const email = await renderEmail(
      "admin-daily-summary",
      {
        queues: [
          { key: "support", count: 2 },
          { key: "followUps", count: 1 },
        ],
      },
      "fr",
    );
    expect(email.subject).toContain("3");
    expect(email.html).toContain("http://localhost:3000/fr/admin/support");
    expect(email.text).toContain("2");
  });

  test("refuses an empty summary", async () => {
    await expect(renderEmail("admin-daily-summary", { queues: [] }, "fr")).rejects.toThrow();
  });
});

describe("support request emails", () => {
  test.each(["fr", "ar", "en"] as const)(
    "the confirmation and the agency's reply render in %s with the support link",
    async (locale) => {
      const received = await renderEmail(
        "support-request-received",
        { kind: "communication" },
        locale,
      );
      expect(received.html).toContain(`http://localhost:3000/${locale}/organizer/support`);
      const updated = await renderEmail(
        "support-request-updated",
        { kind: "sponsorship", note: "Rendez-vous jeudi <b>10 h</b>.\nÀ bientôt." },
        locale,
      );
      expect(updated.html).toContain("&lt;b&gt;10 h&lt;/b&gt;");
      expect(updated.html).toContain(`http://localhost:3000/${locale}/organizer/support`);
      expect(updated.subject.length).toBeGreaterThan(0);
    },
  );

  test("refuses an empty reply", async () => {
    await expect(
      renderEmail("support-request-updated", { kind: "organization", note: " " }, "fr"),
    ).rejects.toThrow();
  });
});

describe("registration emails", () => {
  const card = (locale: "fr" | "ar" | "en", overrides: Record<string, unknown> = {}) => ({
    eventTitle: locale === "ar" ? "ليلة إنجليزية" : "English Night",
    firstName: locale === "ar" ? "سارة" : "Sara",
    lastName: locale === "ar" ? "الحربي" : "Al Harbi",
    reference: "3E4F-5A6B",
    organizerName: "Comedy Pod",
    organizerLogoUrl: "https://example.test/organizer.png",
    startsAt: "2026-11-20T21:00:00.000Z",
    timeZone: "Africa/Nouakchott",
    venue: "Mukhraj 8, Nouakchott",
    isOnline: false,
    isFree: true,
    priceText: null,
    cardUrl: `http://localhost:3000/${locale}/cards/AbCdEfGhIjKlMnOpQrStUv`,
    qrImageUrl: "http://localhost:3000/api/cards/AbCdEfGhIjKlMnOpQrStUv/qr.png",
    calendarUrl: `http://localhost:3000/api/events/english-night/ics?locale=${locale}`,
    ...overrides,
  });

  test.each(["fr", "ar", "en"] as const)(
    "the card email renders in %s: the card, its QR image, the card and calendar links",
    async (locale) => {
      const payload = card(locale);
      const email = await renderEmail("registration-card", payload, locale);
      expect(email.subject).toContain(payload.eventTitle);
      expect(email.html).toMatch(new RegExp(`<html[^>]*dir="${locale === "ar" ? "rtl" : "ltr"}"`));
      for (const text of [payload.firstName, payload.lastName, "3E4F-5A6B", "Comedy Pod", "21:00"])
        expect(email.html).toContain(text);
      expect(email.html).toContain(`src="${payload.qrImageUrl}"`);
      expect(email.html).toContain(`src="${payload.organizerLogoUrl}"`);
      expect(email.html).toContain(`href="${payload.cardUrl}"`);
      expect(email.html.replaceAll("&amp;", "&")).toContain(payload.calendarUrl);
      expect(email.text).toContain(payload.firstName);
    },
  );

  test.each(["fr", "ar", "en"] as const)(
    "uses the same custom card fields in %s email",
    async (locale) => {
      const payload = card(locale, {
        design: {
          version: 1,
          kind: "custom",
          showAgencyLogo: false,
          orientation: "landscape",
          colors: { background: "FFFFFF", text: "161616", name: "161616", accent: "0F766E" },
          artworkPublicId: null,
          logo: { position: "end", size: 48 },
          fields: {
            name: "top",
            title: "top",
            dates: "details",
            venue: "hidden",
            reference: "bottom",
            customLine: "bottom",
          },
          qr: { position: "end", frame: "accent", size: 128, quietZone: 4 },
          customLine: "Studio Turquoise",
        },
      });
      const { html, text } = await renderEmail("registration-card", payload, locale);
      const design = html.slice(
        html.indexOf('data-card-design="custom"'),
        html.indexOf(`href="${payload.cardUrl}"`),
      );
      expect(design).toContain("Studio Turquoise");
      expect(design).toContain(payload.firstName);
      expect(design).toContain(`src="${payload.qrImageUrl}"`);
      expect(design).toContain(`src="${payload.organizerLogoUrl}"`);
      expect(design).not.toContain("Mukhraj 8");
      expect(design).not.toContain("/email/logo.png");
      expect(text).toContain("Studio Turquoise");
    },
  );

  test.each(["fr", "ar"] as const)(
    "the artwork card in %s email: linked artwork, plate table with QR, no agency logo",
    async (locale) => {
      const payload = card(locale, {
        design: {
          version: 2,
          layout: "artwork_plate",
          kind: "custom",
          showAgencyLogo: false,
          orientation: "portrait",
          artworkPublicId: "dev/card_artwork/example",
          plate: { style: "accent", accent: "C8F169" },
          fields: { dateTime: true, freeLine: "Tenue correcte" },
          qrSizeMm: 37,
        },
      });
      const { html } = await renderEmail("registration-card", payload, locale);
      const design = html.slice(html.indexOf('data-card-design="artwork_plate"'));
      expect(design).toContain("t_card_art_screen/f_auto/dev/card_artwork/example");
      expect(design).toContain(`src="${payload.qrImageUrl}"`);
      expect(design).toContain("Tenue correcte");
      expect(design).toContain(payload.firstName);
      expect(design).toContain("C8F169");
      expect(html.slice(0, html.indexOf("t_card_art_screen"))).toContain(
        `href="${payload.cardUrl}"`,
      );
    },
  );

  test("the cancel link leads to the signed-in cancel page; older cards to the card", async () => {
    const cancelUrl = "http://localhost:3000/fr/inscriptions/annuler/AbCdEfGhIjKlMnOpQrStUv";
    const email = await renderEmail("registration-card", card("fr", { cancelUrl }), "fr");
    expect(email.html).toContain(`href="${cancelUrl}"`);
    expect(email.html).toContain("annuler mon inscription");
    const older = await renderEmail("registration-card", card("fr"), "fr");
    const cardLinks = (html: string) => html.split(`href="${card("fr").cardUrl}"`).length - 1;
    // The older email's cancel link falls back to the card: one more card link.
    expect(cardLinks(older.html)).toBe(cardLinks(email.html) + 1);
    expect(older.html).not.toContain(cancelUrl);
  });

  test.each(["fr", "ar", "en"] as const)(
    "the cancellation email renders in %s: the event, the date, the way back",
    async (locale) => {
      const eventUrl = `http://localhost:3000/${locale}/events/english-night`;
      const email = await renderEmail(
        "registration-cancelled",
        {
          eventTitle: locale === "ar" ? "ليلة إنجليزية" : "English Night",
          startsAt: "2026-11-20T21:00:00.000Z",
          timeZone: "Africa/Nouakchott",
          venue: "Mukhraj 8, Nouakchott",
          cancelledAt: "2026-11-12T10:00:00.000Z",
          eventUrl,
        },
        locale,
      );
      expect(email.subject).toContain(locale === "ar" ? "ليلة إنجليزية" : "English Night");
      expect(email.html).toMatch(new RegExp(`<html[^>]*dir="${locale === "ar" ? "rtl" : "ltr"}"`));
      for (const text of ["21:00", "Mukhraj 8", `href="${eventUrl}"`])
        expect(email.html).toContain(text);
      if (locale === "fr") expect(email.html).toContain("Annulée le 12 nov.");
    },
  );

  test.each(["fr", "ar", "en"] as const)(
    "the event-cancelled email renders in %s with the event's date",
    async (locale) => {
      const email = await renderEmail(
        "event-cancelled",
        {
          eventTitle: "English Night",
          startsAt: "2026-11-20T21:00:00.000Z",
          timeZone: "Africa/Nouakchott",
        },
        locale,
      );
      expect(email.subject).toContain("English Night");
      expect(email.html).toContain("2026");
      expect(email.html).toMatch(new RegExp(`<html[^>]*dir="${locale === "ar" ? "rtl" : "ltr"}"`));
      if (locale === "fr") expect(email.html).toContain("vendredi 20 novembre 2026");
    },
  );

  test.each(["fr", "ar", "en"] as const)(
    "the reminder email renders in %s with the date, venue, map, card, calendar and turn-off link",
    async (locale) => {
      const links = {
        mapUrl: "https://www.google.com/maps/search/?api=1&query=18.08%2C-15.97",
        cardUrl: "https://hec.example/fr/carte/abc",
        calendarUrl: "https://hec.example/api/events/english-night/ics?locale=fr",
        turnOffUrl: "https://hec.example/api/reminders/off?token=t0ken",
      };
      const email = await renderEmail(
        "reminder",
        {
          kind: "d1",
          eventTitle: "English Night",
          startsAt: "2026-11-20T21:00:00.000Z",
          timeZone: "Africa/Nouakchott",
          venue: "Mukhraj 8, Nouakchott",
          isOnline: false,
          ...links,
        },
        locale,
      );
      expect(email.subject).toContain("English Night");
      expect(email.subject).toContain("21:00");
      expect(email.html).toMatch(new RegExp(`<html[^>]*dir="${locale === "ar" ? "rtl" : "ltr"}"`));
      for (const text of [
        "Mukhraj 8",
        ...Object.values(links).map((url) => `href="${url.replace(/&/g, "&amp;")}"`),
      ])
        expect(email.html).toContain(text);
      if (locale === "fr") {
        expect(email.html).toContain("vendredi 20 novembre 2026");
        expect(email.text).toContain("Désactiver les rappels");
      }
    },
  );

  test("an online reminder says so and has no map link", async () => {
    const email = await renderEmail(
      "reminder",
      {
        kind: "d3",
        eventTitle: "Webinaire",
        startsAt: "2026-11-20T21:00:00.000Z",
        timeZone: "Africa/Nouakchott",
        venue: null,
        isOnline: true,
        mapUrl: null,
        cardUrl: "https://hec.example/fr/carte/abc",
        calendarUrl: "https://hec.example/api/events/webinaire/ics?locale=fr",
        turnOffUrl: "https://hec.example/api/reminders/off?token=t0ken",
      },
      "fr",
    );
    expect(email.html).toContain("En ligne");
    expect(email.html).not.toContain("Voir le plan");
  });

  test("an Arabic name is kept whole (no letter-by-letter escaping) in an RTL email", async () => {
    const email = await renderEmail("registration-card", card("ar"), "ar");
    expect(email.html).toContain("سارة");
    expect(email.html).toContain("الحربي");
    expect(email.html).toContain('dir="ltr"');
  });

  test("without the QR option: no image, the reference for manual validation", async () => {
    const email = await renderEmail("registration-card", card("fr", { qrImageUrl: null }), "fr");
    expect(email.html).not.toContain("qr.png");
    expect(email.html).toContain("Validation manuelle");
    expect(email.html).toContain("3E4F-5A6B");
  });

  test("the card block follows the card: lime top, cover, date badge, perforation, white stub", async () => {
    const coverUrl = "https://res.cloudinary.com/demo/image/upload/t_og_image/prod/cover/x";
    const payload = card("fr", { coverUrl, typeName: "Stand-up en anglais" });
    const email = await renderEmail("registration-card", payload, "fr");
    expect(email.html).toContain(`src="${coverUrl}"`);
    expect(email.html).toContain("Stand-up en anglais");
    expect(email.html).toContain('data-card="badge"');
    expect(email.html).toMatch(/data-card="badge"[\s\S]*>20<[\s\S]*>nov</);
    expect(email.html).toMatch(/data-card="stub"[^>]*border-top:2px dashed/);
    expect(email.html).toContain("Carte d’inscription");
    expect(email.html).toContain("Personnelle · à présenter à l’entrée");
  });

  test("a card queued before the cover and subtitle were added still renders", async () => {
    const email = await renderEmail("registration-card", card("fr"), "fr");
    expect(email.html).toContain("English Night");
    expect(email.html).not.toContain("t_og_image");
  });

  test("a confirmation queued before cards existed still renders", async () => {
    const eventUrl = "http://localhost:3000/fr/events/english-night-a1b2c3d4";
    const email = await renderEmail(
      "registration-card",
      { eventTitle: "English Night", eventUrl },
      "fr",
    );
    expect(email.html).toContain(eventUrl);
  });

  test("an incomplete card payload is refused", async () => {
    await expect(
      renderEmail("registration-card", { eventTitle: "English Night" } as never, "fr"),
    ).rejects.toThrow();
    await expect(
      renderEmail("registration-card", card("fr", { reference: "nope" }) as never, "fr"),
    ).rejects.toThrow();
  });
});

describe("account suspension notice", () => {
  test.each([
    ["fr", "Votre compte est suspendu", "https://www.hamed-events.com/contact"],
    ["ar", "تم إيقاف حسابك", "https://www.hamed-events.com/contact"],
    ["en", "Your account has been suspended", "https://www.hamed-events.com/en/contact"],
  ] as const)("explains suspension and links to support in %s", async (locale, subject, form) => {
    const { serverEnv } = await import("../../env");
    const notice = await renderEmail("account-suspended", {}, locale);
    expect(notice.subject).toBe(subject);
    expect(notice.html).toContain(
      serverEnv.AGENCY_CONTACT_EMAIL ? `mailto:${serverEnv.AGENCY_CONTACT_EMAIL}` : form,
    );
    expect(notice.html).toContain(`dir="${locale === "ar" ? "rtl" : "ltr"}"`);
    expect(notice.replyTo).toBe(serverEnv.AGENCY_CONTACT_EMAIL);
  });
});

describe("personal-data request emails", () => {
  test.each(["fr", "ar", "en"] as const)(
    "received, closed and deleted render in %s",
    async (locale) => {
      const received = await renderEmail(
        "data-request-received",
        { kind: "deletion", dueAt: "2026-12-22T10:00:00.000Z", manualReview: false },
        locale,
      );
      expect(received.html).toContain(`dir="${locale === "ar" ? "rtl" : "ltr"}"`);
      expect(received.text).toContain("22");
      const correction = await renderEmail(
        "data-request-received",
        { kind: "rectification", dueAt: "2026-12-22T10:00:00.000Z", manualReview: false },
        locale,
      );
      expect(correction.html).toMatch(/profil|profile/);
      const closed = await renderEmail(
        "data-request-closed",
        { kind: "rectification", note: "Votre nom est corrigé." },
        locale,
      );
      expect(closed.text).toContain("Votre nom est corrigé.");
      const deleted = await renderEmail("account-deleted", {}, locale);
      expect(deleted.subject.length).toBeGreaterThan(0);
    },
  );

  test("the organizer's notice names the event, never the participant", async () => {
    const notice = await renderEmail(
      "registrant-data-corrected",
      {
        eventTitle: "Forum des métiers",
        registrantsUrl: "https://example.test/fr/organizer/events/1/registrants",
      },
      "fr",
    );
    expect(notice.subject).toContain("Forum des métiers");
    expect(notice.html).toContain("https://example.test/fr/organizer/events/1/registrants");
  });
});
