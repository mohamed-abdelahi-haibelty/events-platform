// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { routing } from "@/lib/i18n/routing";

import { accountDestinations } from "./account-destinations";
import { AccountSidebarView } from "./account-sidebar-view";

let pathname = "/registrations";
vi.mock("@/lib/i18n/navigation", () => ({
  usePathname: () => pathname,
  Link: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const LABELS = {
  registrations: "Mes inscriptions",
  settings: "Paramètres",
  myEvents: "Mes événements",
  organizerRequest: "Ma demande organisateur",
  administration: "Administration",
};
let items = accountDestinations(LABELS, false);

const LABEL = "Mon compte";

function renderSidebar() {
  return render(
    <AccountSidebarView
      label={LABEL}
      items={items}
      person={{ fullName: "Sara Al Harbi", initials: "SA", detail: "Mon compte · Riyad" }}
    />,
  );
}

describe("AccountSidebarView", () => {
  it("lists the registrations and the settings, and only existing pages", () => {
    items = accountDestinations(LABELS, false);
    renderSidebar();
    const links = within(screen.getByRole("navigation", { name: "Mon compte" })).getAllByRole(
      "link",
    );
    expect(links.map((link) => link.textContent)).toEqual(["Mes inscriptions", "Paramètres"]);
    for (const item of items) expect(Object.keys(routing.pathnames)).toContain(item.href);
  });

  it("starts with the events of an approved organizer", () => {
    items = accountDestinations(LABELS, true);
    renderSidebar();
    const links = within(screen.getByRole("navigation", { name: "Mon compte" })).getAllByRole(
      "link",
    );
    expect(links.map((link) => link.textContent)).toEqual([
      "Mes événements",
      "Mes inscriptions",
      "Paramètres",
    ]);
    expect(links[0]).toHaveAttribute("href", "/organizer/events");
  });

  it("offers the organizer request's own page to an applicant, outside the settings", () => {
    items = accountDestinations(LABELS, false, true);
    pathname = "/profile/organizer";
    renderSidebar();
    const links = within(screen.getByRole("navigation", { name: "Mon compte" })).getAllByRole(
      "link",
    );
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Mes inscriptions", "/registrations"],
      ["Ma demande organisateur", "/profile/organizer"],
      ["Paramètres", "/profile"],
    ]);
    const current = links.filter((link) => link.getAttribute("aria-current"));
    expect(current.map((link) => link.textContent)).toEqual(["Ma demande organisateur"]);
    pathname = "/registrations";
  });

  it("starts with the console and its waiting items for an administrator", () => {
    items = accountDestinations(LABELS, false, false, 3);
    renderSidebar();
    const links = within(screen.getByRole("navigation", { name: "Mon compte" })).getAllByRole(
      "link",
    );
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Administration 3", "/admin"],
      ["Mes inscriptions", "/registrations"],
      ["Paramètres", "/profile"],
    ]);
  });

  it("marks Paramètres on every settings page, and only it", () => {
    items = accountDestinations(LABELS, false);
    pathname = "/profile/notifications";
    renderSidebar();
    const current = screen.getAllByRole("link").filter((link) => link.getAttribute("aria-current"));
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent("Paramètres");
    expect(current[0]).toHaveAttribute("aria-current", "true");
  });

  it("shows the signed-in person in the profile tile", () => {
    renderSidebar();
    expect(screen.getByText("Sara Al Harbi")).toBeInTheDocument();
    expect(screen.getByText("Mon compte · Riyad")).toBeInTheDocument();
  });
});
