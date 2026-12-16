// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { AccountButtonView } from "./account-button-view";

vi.mock("next-intl", () => ({ useLocale: () => "fr" }));
vi.mock("@/lib/i18n/navigation", () => ({
  Link: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const MENU = {
  accountHint: "(mon compte)",
  myEvents: "Mes événements",
  createEvent: "Créer un événement",
  myRegistrations: "Mes inscriptions",
  settings: "Paramètres",
  signOut: "Se déconnecter",
  signOutFailed: "Une erreur inattendue s’est produite.",
};

describe("AccountButtonView", () => {
  it("offers sign-in when signed out", () => {
    render(<AccountButtonView person={null} labels={{ signIn: "Se connecter" }} />);
    expect(screen.getByRole("link", { name: "Se connecter" })).toHaveAttribute("href", "/sign-in");
  });

  it("opens the account menu from the initials and first name when signed in", () => {
    render(
      <AccountButtonView
        person={{ firstName: "Sara", initials: "SA", organizer: false }}
        labels={{ signIn: "Se connecter", menu: MENU }}
      />,
    );
    // jsdom trims the space that browsers keep before the hidden hint.
    const button = screen.getByRole("button", { name: /^Sara ?\(mon compte\)$/ });
    expect(button).toHaveTextContent("SASara (mon compte)");
    const links = screen.getAllByRole("link", { hidden: true });
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Mes inscriptions", "/registrations"],
      ["Paramètres", "/profile"],
    ]);
    expect(
      screen.getByRole("button", { name: "Se déconnecter", hidden: true }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Se connecter")).not.toBeInTheDocument();
  });

  it("offers an applicant the page of their organizer request", () => {
    render(
      <AccountButtonView
        person={{ firstName: "Sara", initials: "SA", organizer: false, organizerRequest: true }}
        labels={{ signIn: "Se connecter", menu: { ...MENU, organizerRequest: "Ma demande" } }}
      />,
    );
    const links = screen.getAllByRole("link", { hidden: true });
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Mes inscriptions", "/registrations"],
      ["Ma demande", "/profile/organizer"],
      ["Paramètres", "/profile"],
    ]);
  });

  it("starts with the events and creation for an approved organizer", () => {
    render(
      <AccountButtonView
        person={{ firstName: "Sara", initials: "SA", organizer: true }}
        labels={{ signIn: "Se connecter", menu: MENU }}
      />,
    );
    const links = screen.getAllByRole("link", { hidden: true });
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/organizer/events",
      "/organizer/events/new",
      "/registrations",
      "/profile",
    ]);
  });

  it("starts with the console and its waiting items for an administrator", () => {
    render(
      <AccountButtonView
        person={{ firstName: "Sara", initials: "SA", organizer: false, admin: { pending: 4 } }}
        labels={{ signIn: "Se connecter", menu: { ...MENU, administration: "Administration" } }}
      />,
    );
    const links = screen.getAllByRole("link", { hidden: true });
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Administration 4", "/admin"],
      ["Mes inscriptions", "/registrations"],
      ["Paramètres", "/profile"],
    ]);
  });
});
