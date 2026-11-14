// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";

import fr from "@/messages/fr.json";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { DeveloperCredit } from "./developer-credit";

const state = vi.hoisted(() => ({ url: "", locale: "fr" }));
vi.mock("@/lib/env", () => ({
  publicEnv: {
    get NEXT_PUBLIC_DEVELOPER_URL() {
      return state.url;
    },
  },
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () =>
    createTranslator({
      locale: state.locale as "fr" | "ar" | "en",
      messages: { fr, ar, en }[state.locale as "fr" | "ar" | "en"],
      namespace: "developerCredit",
    }),
}));

describe("DeveloperCredit", () => {
  it("renders nothing when the developer URL is empty", async () => {
    state.url = "";
    expect(await DeveloperCredit()).toBeNull();
  });
  for (const locale of ["fr", "ar", "en"]) {
    it(`renders the translated credit with an isolated Latin name (${locale})`, async () => {
      state.url = "https://developer.example.test";
      state.locale = locale;
      render(await DeveloperCredit());
      const link = screen.getByRole("link");
      expect(link).toHaveAttribute("href", state.url);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener");
      expect(screen.getByText("M. Abdellahi Haibelty")).toHaveAttribute("dir", "ltr");
      expect(link.querySelector("svg")).toHaveClass("rtl:-scale-x-100");
      const messages = { fr, ar, en }[locale as "fr" | "ar" | "en"].developerCredit;
      expect(link).toHaveTextContent(`${messages.prefix} ${messages.name}`);
      expect(link).toHaveAccessibleName(messages.label.replace("{name}", messages.name));
    });
  }
});
