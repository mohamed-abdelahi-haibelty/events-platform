// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { NavLink } from "./nav-link";

const LABEL = "Événements";
let pathname = "/events";
vi.mock("@/lib/i18n/navigation", () => ({
  usePathname: () => pathname,
  Link: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

describe("NavLink", () => {
  it("marks its own page as the current page", () => {
    pathname = "/events";
    render(<NavLink href="/events">{LABEL}</NavLink>);
    expect(screen.getByRole("link", { name: LABEL })).toHaveAttribute("aria-current", "page");
  });

  it("marks a section link as current on the pages below it", () => {
    pathname = "/events/[slug]";
    render(
      <NavLink href="/events" section>
        {LABEL}
      </NavLink>,
    );
    expect(screen.getByRole("link", { name: LABEL })).toHaveAttribute("aria-current", "true");
  });

  it("leaves a section link unmarked on a page below it that has its own link", () => {
    pathname = "/organizer/events/new";
    render(
      <NavLink href="/organizer/events" section sectionExcept={["/organizer/events/new"]}>
        {LABEL}
      </NavLink>,
    );
    expect(screen.getByRole("link", { name: LABEL })).not.toHaveAttribute("aria-current");
  });

  it("marks a link on the other pages it stands for, and their pages below", () => {
    const also = ["/organizer/settings", "/organizer/support"];
    for (const path of ["/organizer/settings", "/organizer/support/new"]) {
      pathname = path;
      const { unmount } = render(
        <NavLink href="/organizer/events" section sectionAlso={also}>
          {LABEL}
        </NavLink>,
      );
      expect(screen.getByRole("link", { name: LABEL })).toHaveAttribute("aria-current", "true");
      unmount();
    }
    pathname = "/organizer/settings-archive";
    render(
      <NavLink href="/organizer/events" section sectionAlso={also}>
        {LABEL}
      </NavLink>,
    );
    expect(screen.getByRole("link", { name: LABEL })).not.toHaveAttribute("aria-current");
  });

  it("does not mark a plain link on the pages below it, nor a section on a lookalike path", () => {
    pathname = "/events/[slug]";
    const { unmount } = render(<NavLink href="/events">{LABEL}</NavLink>);
    expect(screen.getByRole("link", { name: LABEL })).not.toHaveAttribute("aria-current");
    unmount();
    pathname = "/events-archive";
    render(
      <NavLink href="/events" section>
        {LABEL}
      </NavLink>,
    );
    expect(screen.getByRole("link", { name: LABEL })).not.toHaveAttribute("aria-current");
  });
});
