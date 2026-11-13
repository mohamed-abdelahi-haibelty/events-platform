// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, test, vi } from "vitest";

const { signOut } = vi.hoisted(() => ({ signOut: vi.fn() }));
vi.mock("next-intl", () => ({ useLocale: () => "en" }));
vi.mock("@/lib/auth/session-actions", () => ({ signOutAction: signOut }));
vi.mock("@/lib/i18n/navigation", () => ({ getPathname: () => "/en/sign-in" }));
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
  } finally {
    act(() => root?.unmount());
    container.remove();
  }
});
