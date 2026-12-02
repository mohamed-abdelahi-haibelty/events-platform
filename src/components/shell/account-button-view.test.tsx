// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { AccountButtonView } from "./account-button-view";

vi.mock("@/lib/i18n/navigation", () => ({
  Link: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const labels = { signIn: "Se connecter", accountHint: "(mon compte)" };

describe("AccountButtonView", () => {
  it("offers sign-in when signed out", () => {
    render(<AccountButtonView person={null} labels={labels} />);
    expect(screen.getByRole("link", { name: "Se connecter" })).toHaveAttribute("href", "/sign-in");
  });

  it("opens my registrations with the person's initials and first name when signed in", () => {
    render(<AccountButtonView person={{ firstName: "Sara", initials: "SA" }} labels={labels} />);
    // jsdom trims the space that browsers keep before the hidden hint.
    const link = screen.getByRole("link", { name: /^Sara ?\(mon compte\)$/ });
    expect(link).toHaveAttribute("href", "/registrations");
    expect(link).toHaveTextContent("SASara (mon compte)");
    expect(screen.queryByText("Se connecter")).not.toBeInTheDocument();
  });
});
