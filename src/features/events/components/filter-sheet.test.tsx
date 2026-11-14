// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { calendarQuery, parseCalendarSearchParams } from "../lib/calendar-filters";
import { FilterFields, type FilterFieldsLabels } from "./filter-fields";
import { FilterSheet } from "./filter-sheet";

const push = vi.fn();
const track = vi.fn();
vi.mock("@/lib/i18n/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/analytics/track", () => ({ track }));

let desktop = false;
beforeEach(() => {
  desktop = false;
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: desktop, media: query }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const LABELS: FilterFieldsLabels = {
  date: "Date",
  presets: {
    today: "Aujourd’hui",
    "this-week": "Cette semaine",
    "this-month": "Ce mois",
    custom: "Choisir…",
  },
  from: "Du",
  to: "Au",
  city: "Ville",
  domain: "Domaine",
  type: "Type",
  sponsors: "Cherche des sponsors",
  sponsorsHint: "Seulement les événements qui cherchent des sponsors",
};
const OPTIONS = {
  domains: [
    { slug: "culture", label: "Culture" },
    { slug: "sante", label: "Santé" },
  ],
  types: [{ slug: "forum", label: "Forum" }],
  cities: [
    { slug: "kiffa", label: "Kiffa" },
    { slug: "nouakchott", label: "Nouakchott" },
  ],
};

function renderForUrl(search: Record<string, string | string[]>) {
  const filters = parseCalendarSearchParams(search);
  render(
    <FilterSheet
      action="/fr/evenements"
      resetHref="/fr/evenements"
      closeHref="/fr/evenements#calendar-results"
      buttonClasses={{ toggle: "", close: "", apply: "" }}
      labels={{
        open: "Filtres",
        title: "Filtres",
        close: "Fermer",
        reset: "Réinitialiser",
        apply: "Voir",
      }}
    >
      <FilterFields filters={filters} options={OPTIONS} labels={LABELS} />
    </FilterSheet>,
  );
}

const box = (name: string | RegExp) => screen.getByRole<HTMLInputElement>("checkbox", { name });
const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });

describe("filter bar and URL", () => {
  test("the form shows the filters of the URL", () => {
    renderForUrl({ city: "kiffa", domain: ["sante"], date: "this-week", sponsors: "1" });
    expect(box("Kiffa").checked).toBe(true);
    expect(box("Nouakchott").checked).toBe(false);
    expect(box("Santé").checked).toBe(true);
    expect(radio("Cette semaine").checked).toBe(true);
    expect(box(/^Cherche des sponsors/).checked).toBe(true);
  });

  test("applying the form navigates to the canonical URL of the new selection", async () => {
    renderForUrl({ city: "kiffa", view: "for-you" });
    fireEvent.click(box("Nouakchott"));
    fireEvent.click(box("Culture"));
    fireEvent.click(radio("Aujourd’hui"));
    fireEvent.click(screen.getByRole("button", { name: "Voir" }));

    const expected = {
      domain: ["culture"],
      city: ["kiffa", "nouakchott"],
      date: "today",
      view: "for-you",
    };
    expect(push).toHaveBeenCalledWith({ pathname: "/events", query: expected }, { scroll: true });
    // The new URL reads back as the same filters (round trip).
    expect(calendarQuery(parseCalendarSearchParams(expected))).toEqual(expected);
    await vi.waitFor(() =>
      expect(track).toHaveBeenCalledWith("events_filtered", {
        filters: ["domain", "city", "date"],
      }),
    );
  });

  test("on desktop each change applies at once; a typed date selects the custom range", () => {
    desktop = true;
    renderForUrl({});
    fireEvent.change(screen.getByLabelText("Du"), { target: { value: "2026-12-01" } });
    expect(radio("Choisir…").checked).toBe(true);
    expect(push).toHaveBeenLastCalledWith(
      { pathname: "/events", query: { date: "custom", from: "2026-12-01" } },
      { scroll: false },
    );
  });

  test("without filters in the form, applying returns to the unfiltered calendar", () => {
    renderForUrl({ type: "forum" });
    fireEvent.click(box("Forum"));
    fireEvent.click(screen.getByRole("button", { name: "Voir" }));
    expect(push).toHaveBeenCalledWith({ pathname: "/events", query: {} }, { scroll: true });
  });
});
