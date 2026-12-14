// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OrganizerSidebarBody, type SidebarEvent } from "./organizer-sidebar-body";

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
  stage: "live",
  qrEnabled: true,
  customCardEnabled: true,
  optionsPending: false,
  sponsorInbox: true,
} satisfies SidebarEvent;

const LABELS = {
  events: "Mes événements",
  create: "Créer un événement",
  overview: "Vue d’ensemble",
  edit: "Modifier l’événement",
  registrants: "Inscrits",
  attendance: "Présences",
  scanAgents: "Agents de scan",
  report: "Rapport",
  sponsors: "Demandes de sponsoring",
  options: "Options",
  myOptions: "Mes options",
  card: "Carte personnalisée",
  support: "Aide de l’agence",
  settings: "Profil public",
  eventNav: "Gérer {title}",
};

const LABEL = "Espace organisateur";

const ICONS = Object.fromEntries(
  Object.keys(LABELS)
    .filter((key) => key !== "eventNav")
    .map((key) => [key, null]),
) as Record<Exclude<keyof typeof LABELS, "eventNav">, null>;

function renderBody(event: SidebarEvent = EVENT) {
  return render(
    <OrganizerSidebarBody
      label={LABEL}
      events={[event]}
      eventCount={3}
      labels={LABELS}
      icons={ICONS}
      optionPills={{ available: "Activer", pending: "En cours" }}
    />,
  );
}

function navLinks() {
  return within(screen.getByRole("navigation", { name: LABEL })).getAllByRole("link");
}

function eventLinks() {
  return within(screen.getByRole("navigation", { name: "Gérer English Night" })).getAllByRole(
    "link",
  );
}

describe("OrganizerSidebarBody", () => {
  beforeEach(() => {
    params = {};
    pathname = "/organizer";
  });

  it("without a current event, offers creation and the organizer's destinations", () => {
    pathname = "/organizer/events";
    renderBody();
    expect(screen.getByRole("link", { name: "Créer un événement" })).toHaveAttribute(
      "href",
      "/organizer/events/new",
    );
    expect(navLinks().map((link) => link.textContent)).toEqual([
      "Mes événements3",
      "Mes options",
      "Profil public",
      "Aide de l’agence",
    ]);
    expect(screen.queryByText("English Night")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /^Gérer/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Mes événements/ })).toHaveAttribute(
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
    expect(eventLinks().map((link) => link.textContent)).toEqual([
      "Vue d’ensemble",
      "Inscrits",
      "Présences",
      "Agents de scan",
      "Rapport",
      "Demandes de sponsoring",
      "Options",
      "Carte personnalisée",
    ]);
    expect(screen.getByRole("link", { name: "Vue d’ensemble" })).toHaveAttribute(
      "href",
      `/organizer/events/${EVENT.id}/overview`,
    );
    const current = eventLinks().filter((link) => link.getAttribute("aria-current"));
    expect(current.map((link) => link.textContent)).toEqual(["Inscrits"]);
  });

  it("lists scan agents, the custom card and sponsoring only when they apply", () => {
    params = { id: EVENT.id };
    pathname = "/organizer/events/[id]/overview";
    renderBody({ ...EVENT, qrEnabled: false, customCardEnabled: false, sponsorInbox: false });
    expect(eventLinks().map((link) => link.textContent)).toEqual([
      "Vue d’ensemble",
      "Inscrits",
      "Présences",
      "Rapport",
      "Options Activer",
    ]);
  });

  it("the event's options carry a pill until the QR option works", () => {
    params = { id: EVENT.id };
    pathname = "/organizer/events/[id]/overview";
    renderBody({ ...EVENT, qrEnabled: false, optionsPending: true });
    expect(screen.getByRole("link", { name: /^Options/ })).toHaveTextContent("Options En cours");
  });

  it("before publication, offers only the overview and the editor", () => {
    params = { id: EVENT.id };
    pathname = "/organizer/events/[id]";
    renderBody({ ...EVENT, stage: "draft" });
    expect(eventLinks().map((link) => link.textContent)).toEqual([
      "Vue d’ensemble",
      "Modifier l’événement",
      "Options",
    ]);
    expect(screen.getByRole("link", { name: "Modifier l’événement" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("ignores an address id that is not one of the organizer's events", () => {
    params = { id: "0b9e7d2c-2222-4c5a-9a59-2a2c0b1d0002" };
    renderBody();
    expect(screen.queryByText("English Night")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Inscrits" })).not.toBeInTheDocument();
  });
});
