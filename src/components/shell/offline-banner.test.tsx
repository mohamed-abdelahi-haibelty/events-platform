// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { OfflineBanner } from "./offline-banner";

const TITLE = "Hors connexion";
const MESSAGE = "Pas de réseau pour le moment.";

function setOnline(isOnline: boolean) {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(isOnline);
  act(() => {
    window.dispatchEvent(new Event(isOnline ? "online" : "offline"));
  });
}

describe("OfflineBanner", () => {
  it("appears when the connection drops and disappears when it returns", () => {
    render(<OfflineBanner title={TITLE} message={MESSAGE} />);
    const region = screen.getByRole("status");
    expect(region).toBeEmptyDOMElement();

    setOnline(false);
    expect(region).toHaveTextContent("Hors connexion · Pas de réseau pour le moment.");

    setOnline(true);
    expect(region).toBeEmptyDOMElement();
  });

  it("shows straight away when the page opens offline", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(<OfflineBanner title={TITLE} message={MESSAGE} />);
    expect(screen.getByRole("status")).toHaveTextContent("Hors connexion");
  });
});
