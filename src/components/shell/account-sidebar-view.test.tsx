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

const items = accountDestinations({
  registrations: "Mes inscriptions",
  profile: "Profil",
  interests: "Centres d’intérêt",
  reminders: "Rappels",
  preferences: "Préférences",
  organizer: "Espace organisateur",
  data: "Mes données",
});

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
  it("lists the design's entries first, in order, and only existing pages", () => {
    renderSidebar();
    const links = within(screen.getByRole("navigation", { name: "Mon compte" })).getAllByRole(
      "link",
    );
    expect(links.slice(0, 4).map((link) => link.textContent)).toEqual([
      "Mes inscriptions",
      "Profil",
      "Centres d’intérêt",
      "Rappels",
    ]);
    expect(links.at(-1)?.textContent).toBe("Mes données");
    for (const item of items) expect(Object.keys(routing.pathnames)).toContain(item.href);
  });

  it("marks the current page, and only it", () => {
    pathname = "/profile/notifications";
    renderSidebar();
    const current = screen.getAllByRole("link").filter((link) => link.getAttribute("aria-current"));
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent("Rappels");
    expect(current[0]).toHaveAttribute("aria-current", "page");
  });

  it("shows the signed-in person in the profile tile", () => {
    renderSidebar();
    expect(screen.getByText("Sara Al Harbi")).toBeInTheDocument();
    expect(screen.getByText("Mon compte · Riyad")).toBeInTheDocument();
  });
});
