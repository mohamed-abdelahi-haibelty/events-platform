// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { installDevice } from "../lib/device";
import { IosGuide, OpenInBrowserGuide } from "./install-guide";

const labels = {
  iosSharePhone: "Share at the bottom",
  iosShareTablet: "Share at the top",
  iosAdd: "Add to Home Screen",
  iosConfirm: "Tap Add",
  browserSafari: "Open in Safari",
  browserChrome: "Open in Chrome",
  whatsapp: "Open the WhatsApp link menu",
  facebook: "Open the Facebook menu",
  instagram: "Open the Instagram menu",
  tiktok: "Open the TikTok menu",
  otherBrowser: "Open the browser menu",
  copy: "Copy link",
  copied: "Link copied",
  copyFailed: "Select the link to copy",
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([
  ["iPhone", 5, "bottom", "Share at the bottom"],
  ["Macintosh", 5, "top", "Share at the top"],
])(
  "shows the %s Share location on the logical end of the RTL toolbar",
  (ua, touches, location, share) => {
    render(
      <div dir="rtl">
        <IosGuide labels={labels} tablet={installDevice(ua, touches).tablet} />
      </div>,
    );
    const illustration = screen.getByRole("img", { name: share });
    expect(illustration.closest('[dir="rtl"]')).not.toBeNull();
    expect(illustration).toHaveAttribute("data-toolbar", location);
    expect(illustration.querySelectorAll(".justify-end")).toHaveLength(2);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  },
);

it("gives WhatsApp directions and copies only the public guide URL", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  const device = installDevice("Mozilla iPhone WhatsApp");
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(
    <OpenInBrowserGuide
      labels={labels}
      browser={device.browser}
      ios={device.ios}
      href="/fr/install"
      copyClassName=""
    />,
  );
  expect(screen.getByText(labels.whatsapp)).toBeVisible();
  expect(screen.getByText(labels.browserSafari)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: labels.copy }));
  expect(await screen.findByText(labels.copied)).toBeVisible();
  expect(writeText).toHaveBeenCalledWith(new URL("/fr/install", window.location.origin).href);
});
