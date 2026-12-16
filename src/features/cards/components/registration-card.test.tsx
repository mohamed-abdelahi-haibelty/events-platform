// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, test } from "vitest";

import { formats } from "@/lib/i18n/formats";
import ar from "@/messages/ar.json";
import fr from "@/messages/fr.json";

import { DEFAULT_CARD_DESIGN, STANDARD_CARD_TEMPLATE } from "../lib/template";
import type { CardView } from "../queries";
import { RegistrationCard } from "./registration-card";

const TOKEN = "v1.d2611.AZXzonweHUCai4wtPk9aawGV86IAAHq8je8BI0VniatZt5_C1x7e.c2lnbmF0dXJl";

const base: CardView = {
  checkedInAt: null,
  state: "valid",
  qrToken: TOKEN,
  firstName: "Sara",
  lastName: "Al Harbi",
  reference: "3E4F-5A6B",
  registeredAt: new Date("2026-11-12T10:00:00Z"),
  cancelledAt: null,
  event: {
    slug: "english-night",
    title: "English Night",
    typeName: "Stand-up",
    isFree: true,
    priceText: null,
    startsAt: new Date("2026-11-20T21:00:00Z"),
    endsAt: new Date("2026-11-20T23:00:00Z"),
    timeZone: "Africa/Nouakchott",
    venue: "Mukhraj 8, Nouakchott",
    isOnline: false,
    coverPublicId: null,
  },
  organizer: { name: "Comedy Pod", logoPublicId: null },
  template: STANDARD_CARD_TEMPLATE.config,
};

function renderCard(card: CardView, locale: "fr" | "ar" = "fr") {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={(locale === "fr" ? fr : ar) as typeof fr}
      formats={formats}
      timeZone="UTC"
    >
      <div dir={locale === "ar" ? "rtl" : "ltr"}>
        <RegistrationCard card={card} />
      </div>
    </NextIntlClientProvider>,
  );
}

describe("RegistrationCard", () => {
  test("valid: the names, both logos, event details and a scannable QR", () => {
    renderCard(base);
    const card = screen.getByTestId("registration-card");
    expect(card).toHaveAttribute("data-state", "valid");
    expect(within(card).getByText("Sara")).toBeInTheDocument();
    expect(within(card).getByText("Al Harbi")).toBeInTheDocument();
    expect(within(card).getAllByText("Events.mr").length).toBeGreaterThan(0);
    // In the organizer pill and, isolated, at the end of the person line.
    expect(within(card).getAllByText("Comedy Pod")).toHaveLength(2);
    expect(within(card).getByText(/^1 personne ·/)).toBeInTheDocument();
    expect(within(card).getByText("CP")).toBeInTheDocument();
    expect(within(card).getByText("English Night")).toBeInTheDocument();
    expect(within(card).getByText("Entrée gratuite")).toBeInTheDocument();
    expect(within(card).getByText("Mukhraj 8, Nouakchott")).toBeInTheDocument();
    expect(within(card).getByText("21:00")).toBeInTheDocument();
    const qr = screen.getByTestId("card-qr");
    expect(qr).toHaveAttribute("dir", "ltr");
    expect(qr).toHaveAttribute("data-token", TOKEN);
    expect(within(qr).getByRole("img", { name: fr.card.qrLabel })).toBeInTheDocument();
    expect(screen.getByTestId("card-reference")).toHaveTextContent("N°3E4F-5A6B");
  });

  test("uses the organizer image when a logo is available", () => {
    const { container } = renderCard({
      ...base,
      organizer: { name: "Comedy Pod", logoPublicId: "hec/organizers/logos/fixture" },
    });
    expect(container.querySelector(".rc-organizer-logo img")).toBeInTheDocument();
    expect(screen.queryByText("CP")).toBeNull();
  });

  test("no QR option: no code, the reference in large type for manual validation", () => {
    renderCard({ ...base, state: "no_qr", qrToken: null });
    expect(screen.queryByTestId("card-qr")).toBeNull();
    expect(screen.getByText(fr.card.manual.title)).toBeInTheDocument();
    expect(screen.getAllByText("3E4F-5A6B")).toHaveLength(2);
  });

  test("cancelled: a clear cancelled state and no QR", () => {
    renderCard({
      ...base,
      state: "cancelled",
      qrToken: null,
      cancelledAt: new Date("2026-11-12T10:00:00Z"),
    });
    expect(screen.getByTestId("registration-card")).toHaveAttribute("data-state", "cancelled");
    expect(screen.queryByTestId("card-qr")).toBeNull();
    expect(screen.getByText("Inscription annulée le 12 nov.")).toBeInTheDocument();
    expect(screen.getByText("Annulée")).toBeInTheDocument();
  });

  test("event cancelled: greyed out with the event's cancellation, no QR", () => {
    renderCard({ ...base, state: "event_cancelled", qrToken: null });
    expect(screen.getByTestId("registration-card")).toHaveAttribute(
      "data-state",
      "event_cancelled",
    );
    expect(screen.queryByTestId("card-qr")).toBeNull();
    expect(screen.getByText(fr.card.eventCancelled.title)).toBeInTheDocument();
    expect(screen.getByText(fr.card.eventCancelled.band)).toBeInTheDocument();
  });

  test("past: the thank-you with the mascot instead of the code", () => {
    renderCard({ ...base, state: "past", qrToken: null });
    expect(screen.getByTestId("registration-card")).toHaveAttribute("data-state", "past");
    expect(screen.queryByTestId("card-qr")).toBeNull();
    expect(screen.getByText(fr.card.past.thanks)).toBeInTheDocument();
    expect(screen.getByText("Événement terminé le 20 nov.")).toBeInTheDocument();
  });

  test("zones are placed from the millimetre geometry with logical properties", () => {
    const { container } = renderCard(base);
    const cover = container.querySelector<HTMLElement>(".rc-cover");
    expect(cover?.style.insetInlineStart).toBe("6em");
    expect(cover?.style.top).toBe("26em");
    expect(cover?.style.width).toBe("93em");
    const qr = container.querySelector<HTMLElement>(".rc-qr");
    expect(qr?.style.width).toBe("42em");
    expect(qr?.style.height).toBe("42em");
  });

  test("a long title shrinks to stay on one line", () => {
    const { container } = renderCard({
      ...base,
      event: { ...base.event, title: "Forum national des études supérieures" },
    });
    const size = Number.parseFloat(
      container.querySelector<HTMLElement>(".rc-title")?.style.fontSize ?? "",
    );
    expect(size).toBeLessThan(8.2);
  });

  test("the organizer slot follows the template, and added events show their organizer name", () => {
    renderCard({
      ...base,
      template: {
        ...STANDARD_CARD_TEMPLATE.config,
        logoSlots: { platform: true, organizer: false },
      },
    });
    expect(screen.queryByText("Comedy Pod")).toBeNull();
  });

  test("Arabic: RTL text with the Arabic name intact; QR and reference stay LTR", () => {
    renderCard(
      {
        ...base,
        firstName: "سارة",
        lastName: "الحربي",
        event: { ...base.event, title: "ليلة إنجليزية" },
      },
      "ar",
    );
    expect(screen.getByText("سارة")).toBeInTheDocument();
    expect(screen.getByText("الحربي")).toBeInTheDocument();
    expect(screen.getByText(ar.card.label, { selector: "span" })).toBeInTheDocument();
    expect(screen.getByTestId("card-qr")).toHaveAttribute("dir", "ltr");
    expect(screen.getByTestId("card-reference")).toHaveAttribute("dir", "ltr");
    // Western digits in Arabic.
    expect(screen.getByText("21:00")).toBeInTheDocument();
  });

  describe("edited design", () => {
    test("Arabic: the reference line runs right to left and only the code stays LTR", () => {
      renderCard({ ...base, state: "no_qr", template: DEFAULT_CARD_DESIGN }, "ar");
      const code = screen
        .getAllByTestId("card-reference")
        .find((element) => element.tagName === "BDI");
      expect(code).toHaveAttribute("dir", "ltr");
      expect(code).toHaveTextContent(/^3E4F-5A6B$/);
      expect(code?.parentElement).not.toHaveAttribute("dir");
      expect(code?.parentElement).toHaveTextContent(ar.card.referencePrefix);
    });

    test("an admin preview has no heading; a participant's card has one", () => {
      const card = { ...base, template: DEFAULT_CARD_DESIGN };
      const { unmount } = renderCard(card);
      expect(screen.getByRole("heading", { name: "English Night" })).toBeInTheDocument();
      unmount();
      render(
        <NextIntlClientProvider locale="fr" messages={fr} formats={formats} timeZone="UTC">
          <RegistrationCard card={card} preview={{ sampleLogo: true }} />
        </NextIntlClientProvider>,
      );
      expect(screen.queryByRole("heading")).toBeNull();
      expect(screen.getByText("CP")).toBeInTheDocument();
    });
  });

  describe("artwork plate (organizer artwork)", () => {
    const plate = {
      version: 2,
      layout: "artwork_plate",
      kind: "custom",
      showAgencyLogo: false,
      orientation: "portrait",
      artworkPublicId: "dev/card_artwork/example",
      plate: { style: "white" },
      fields: { dateTime: true, freeLine: "Tenue correcte" },
      qrSizeMm: 37,
    } as const;
    const artCard = { ...base, template: plate };

    test.each(["fr", "ar"] as const)(
      "%s: artwork, fixed plate with QR, name and reference, never the Events.mr logo",
      (locale) => {
        renderCard(artCard, locale);
        const card = screen.getByTestId("registration-card");
        expect(card).toHaveAttribute("data-layout", "artwork_plate");
        expect(card).toHaveAttribute("dir", "ltr");
        expect(within(card).queryByText("Events.mr")).toBeNull();
        const plateBox = screen.getByTestId("card-plate");
        expect(plateBox).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
        // Same physical place in every language.
        expect(plateBox.style.left).toBe("5em");
        expect(plateBox.style.top).toBe("96em");
        expect(within(plateBox).getByTestId("card-qr")).toHaveAttribute("dir", "ltr");
        expect(within(plateBox).getByText("Sara")).toBeInTheDocument();
        expect(within(plateBox).getByText("Tenue correcte")).toBeInTheDocument();
        expect(within(plateBox).getByTestId("card-reference")).toHaveTextContent("3E4F-5A6B");
        expect(card.style.getPropertyValue("--ap-qr")).toBe("37em");
      },
    );

    test("landscape puts the plate on the right; date can be hidden", () => {
      renderCard({
        ...artCard,
        template: { ...plate, orientation: "landscape", fields: { dateTime: false } },
      });
      const plateBox = screen.getByTestId("card-plate");
      expect(plateBox.style.left).toBe("96em");
      expect(plateBox.style.top).toBe("5em");
      expect(screen.queryByText("21:00")).toBeNull();
    });

    test.each([
      ["no_qr", null, "card-reference"],
      ["cancelled", null, null],
      ["past", null, null],
      ["checked_in", TOKEN, "card-qr"],
    ] as const)("state %s renders inside the plate", (state, qrToken, testId) => {
      renderCard({
        ...artCard,
        state,
        qrToken,
      });
      const card = screen.getByTestId("registration-card");
      expect(card).toHaveAttribute("data-state", state);
      if (testId)
        expect(
          within(screen.getByTestId("card-plate")).getAllByTestId(testId).length,
        ).toBeGreaterThan(0);
      if (state !== "checked_in") expect(screen.queryByTestId("card-qr")).toBeNull();
      expect(within(card).queryByText("Events.mr")).toBeNull();
    });
  });
});
