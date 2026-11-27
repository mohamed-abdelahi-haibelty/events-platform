// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";

import fr from "@/messages/fr.json";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { COMPANY_URL, DeveloperCredit } from "./developer-credit";

const state = vi.hoisted(() => ({ url: "", locale: "fr" }));
vi.mock("@/lib/env", () => ({
  publicEnv: {
    get NEXT_PUBLIC_DEVELOPER_URL() {
      return state.url;
    },
  },
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) =>
    createTranslator({
      locale: state.locale as "fr" | "ar" | "en",
      messages: { fr, ar, en }[state.locale as "fr" | "ar" | "en"],
      namespace: namespace as "developerCredit",
    }),
}));

describe("DeveloperCredit", () => {
  it("renders only the copyright when the developer URL is empty", async () => {
    state.url = "";
    state.locale = "fr";
    render(await DeveloperCredit());
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", COMPANY_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.parentElement).toHaveTextContent(
      "© 2026 Hamed Events & Communication. Tous droits réservés.",
    );
  });
  for (const locale of ["fr", "ar", "en"]) {
    it(`renders the translated credit with an isolated Latin name (${locale})`, async () => {
      state.url = "https://developer.example.test";
      state.locale = locale;
      render(await DeveloperCredit());
      const [company, link] = screen.getAllByRole("link") as [HTMLElement, HTMLElement];
      expect(link).toHaveAttribute("href", state.url);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener");
      expect(screen.getByText("M. Abdellahi Haibelty")).toHaveAttribute("dir", "ltr");
      expect(link.querySelector("svg")).toHaveClass("rtl:-scale-x-100");
      const messages = { fr, ar, en }[locale as "fr" | "ar" | "en"].developerCredit;
      expect(link).toHaveTextContent(`${messages.prefix} ${messages.name}`);
      expect(link).toHaveAccessibleName(messages.label.replace("{name}", messages.name));
      const copyright = { fr, ar, en }[locale as "fr" | "ar" | "en"].copyright;
      expect(company).toHaveAttribute("href", COMPANY_URL);
      expect(company).toHaveAttribute("rel", "noopener");
      expect(company).toHaveAccessibleName(copyright.label.replace("{name}", copyright.name));
      expect(company.parentElement).toHaveTextContent(
        `${copyright.prefix} ${copyright.name}${copyright.suffix}`,
      );
    });
  }
});
