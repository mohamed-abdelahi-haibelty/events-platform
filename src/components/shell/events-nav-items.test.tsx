// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, test, vi } from "vitest";

import { EventsNavItems } from "./events-nav-items";

let pathname = "/events";
let query = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query) }));
vi.mock("@/lib/i18n/navigation", () => ({
  usePathname: () => pathname,
  Link: ({ href, children, ...props }: { href: unknown; children: ReactNode }) => (
    <a href={typeof href === "string" ? href : "/events?view=for-you"} {...props}>
      {children}
    </a>
  ),
}));

test.each([
  ["/events", "city=kiffa", "page", null],
  ["/events", "view=for-you", null, "page"],
  ["/events/[slug]", "", "true", null],
  ["/", "view=for-you", null, null],
])("on %s?%s the right link is current", (path, search, events, forYou) => {
  pathname = path;
  query = search;
  render(<EventsNavItems className="" labels={{ events: "Events", forYou: "For you" }} />);
  expect(screen.getByRole("link", { name: "Events" }).getAttribute("aria-current")).toBe(events);
  expect(screen.getByRole("link", { name: "For you" }).getAttribute("aria-current")).toBe(forYou);
});
