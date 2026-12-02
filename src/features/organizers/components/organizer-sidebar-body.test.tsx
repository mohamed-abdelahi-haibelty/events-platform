// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OrganizerSidebarBody } from "./organizer-sidebar-body";

let params: { id?: string } = {};
let pathname = "/organizer";
vi.mock("next/navigation", () => ({ useParams: () => params }));
vi.mock("@/lib/i18n/navigation", () => ({
  usePathname: () => pathname,
  Link: ({
    href,
    children,
    ...props
  }: {
    href: string | { pathname: string; params?: { id: string } };
    children: ReactNode;
  }) => (
    <a
      href={
        typeof href === "string" ? href : href.pathname.replace("[id]", href.params?.id ?? "[id]")
      }
      data-template={typeof href === "string" ? href : href.pathname}
      {...props}
    >
      {children}
    </a>
  ),
}));

const EVENT = {
  id: "0b9e7d2c-1111-4c5a-9a59-2a2c0b1d0001",
  title: "English Night",
  coverUrl: null,
  detail: "20 nov. · publié",
};

const LABELS = {
  dashboard: "Tableau de bord",
  events: "Mes événements",
  create: "Créer un événement",
  registrants: "Inscrits",
  attendance: "Présences",
  scanAgents: "Agents de scan",
  options: "Options",
  card: "Carte personnalisée",
  support: "Accompagnement",
  settings: "Paramètres",
  account: "Compte",
};

const LABEL = "Espace organisateur";

const ICONS = Object.fromEntries(Object.keys(LABELS).map((key) => [key, null])) as Record<
  keyof typeof LABELS,
  null
>;

function renderBody() {
  return render(
    <OrganizerSidebarBody
      label={LABEL}
      events={[EVENT]}
      eventCount={3}
      labels={LABELS}
      icons={ICONS}
    />,
  );
}

function navLinks() {
  return within(screen.getByRole("navigation", { name: LABEL })).getAllByRole("link");
}

describe("OrganizerSidebarBody", () => {
  beforeEach(() => {
    params = {};
    pathname = "/organizer";
  });

  it("without a current event, lists only the workspace destinations", () => {
    renderBody();
    expect(navLinks().map((link) => link.textContent)).toEqual([
      "Tableau de bord",
      "Mes événements3",
      "Créer un événement",
      "Accompagnement",
      "Paramètres",
      "Compte",
    ]);
    expect(screen.queryByText("English Night")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tableau de bord" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("on an event page, shows the event and its pages, the current one marked", () => {
    params = { id: EVENT.id };
    pathname = "/organizer/events/[id]/registrants";
    renderBody();
    const tile = screen.getByRole("link", { name: /English Night/ });
    expect(tile).toHaveTextContent("English Night20 nov. · publié");
    expect(tile).toHaveAttribute("href", `/organizer/events/${EVENT.id}/overview`);
    expect(navLinks().map((link) => link.textContent)).toEqual([
      "Tableau de bord",
      "Mes événements3",
      "Créer un événement",
      "Inscrits",
      "Présences",
      "Agents de scan",
      "Options",
      "Carte personnalisée",
      "Accompagnement",
      "Paramètres",
      "Compte",
    ]);
    expect(screen.getByRole("link", { name: "Tableau de bord" })).toHaveAttribute(
      "href",
      `/organizer/events/${EVENT.id}/overview`,
    );
    const current = navLinks().filter((link) => link.getAttribute("aria-current"));
    expect(current.map((link) => link.textContent)).toEqual(["Inscrits"]);
  });

  it("ignores an address id that is not one of the organizer's events", () => {
    params = { id: "0b9e7d2c-2222-4c5a-9a59-2a2c0b1d0002" };
    renderBody();
    expect(screen.queryByText("English Night")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Inscrits" })).not.toBeInTheDocument();
  });
});
