// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, test, vi } from "vitest";

const { signOut, clearOfflineData } = vi.hoisted(() => ({
  signOut: vi.fn(),
  clearOfflineData: vi.fn(() => Promise.resolve()),
}));
vi.mock("next-intl", () => ({ useLocale: () => "en" }));
vi.mock("@/lib/auth/session-actions", () => ({ signOutAction: signOut }));
vi.mock("@/lib/i18n/navigation", () => ({ getPathname: () => "/en/sign-in" }));
vi.mock("@/lib/pwa/offline-cache", () => ({ clearUserOfflineData: clearOfflineData }));
// No push subscription in this browser: signing out sends no endpoint.
vi.mock("@/lib/pwa/push-client", () => ({ currentPushSubscription: async () => null }));
import { SignOutButtons } from "./sign-out-buttons";

test("sign-out cannot accept a click before hydration and becomes usable afterward", async () => {
  const element = <SignOutButtons labels={{ one: "Sign out", all: "Sign out everywhere" }} />;
  const container = document.createElement("div");
  document.body.append(container);
  container.innerHTML = renderToString(element);
  const button = screen.getByRole("button", { name: "Sign out" });
  expect(button).toBeDisabled();
  fireEvent.click(button);
  expect(signOut).not.toHaveBeenCalled();
  let root: ReturnType<typeof hydrateRoot> | undefined;
  try {
    await act(async () => {
      root = hydrateRoot(container, element);
    });
    expect(button).toBeEnabled();
    signOut.mockResolvedValueOnce({ ok: false, error: { message: "Please try again" } });
    await act(async () => {
      fireEvent.click(button);
    });
    expect(signOut).toHaveBeenCalledWith({ everywhere: false }, "en");
    expect(screen.getByRole("alert")).toHaveTextContent("Please try again");
    // A failed sign-out keeps the user's saved cards on the device.
    expect(clearOfflineData).not.toHaveBeenCalled();

    signOut.mockResolvedValueOnce({ ok: true, data: { signedOut: true } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    });
    expect(clearOfflineData).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root?.unmount());
    container.remove();
  }
});
