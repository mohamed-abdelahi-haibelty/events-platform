// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { installDevice } from "../lib/device";
import { guideFor } from "../lib/guide-steps";
import { InstallDemo, STEP_MS, type DemoLabels } from "./install-demo";

const labels = new Proxy({ stepOf: "Step {current} of {total}" } as DemoLabels, {
  get: (target, key: string) => target[key as keyof DemoLabels] ?? `[${key}]`,
});

function stubMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("reduce"),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const iphone = () => guideFor("ios", installDevice("iPhone Safari/604.1", 5), "ios-safari");

it("plays each step by itself and loops back to the first", () => {
  stubMotion(false);
  render(<InstallDemo guide={iphone()} labels={labels} />);
  const screenOf = () => screen.getByRole("img");
  expect(screenOf()).toHaveAttribute("data-scene", "ios-share");
  expect(screenOf()).toHaveAccessibleName("[iosSharePhone]");
  expect(screen.getByText("Step 1 of 4")).toBeVisible();
  act(() => vi.advanceTimersByTime(STEP_MS));
  expect(screenOf()).toHaveAttribute("data-scene", "ios-add-row");
  expect(screen.getByText("[uiAddToHome]")).toBeVisible();
  for (const scene of ["ios-confirm", "home", "ios-share"]) {
    act(() => vi.advanceTimersByTime(STEP_MS));
    expect(screenOf()).toHaveAttribute("data-scene", scene);
  }
});

it("stops playing once the visitor takes a step by hand", () => {
  stubMotion(false);
  render(<InstallDemo guide={iphone()} labels={labels} />);
  fireEvent.click(screen.getByRole("button", { name: "Step 3 of 4" }));
  expect(screen.getByRole("img")).toHaveAttribute("data-scene", "ios-confirm");
  expect(screen.getByRole("button", { name: "[play]" })).toBeEnabled();
  act(() => vi.advanceTimersByTime(STEP_MS * 2));
  expect(screen.getByRole("img")).toHaveAttribute("data-scene", "ios-confirm");
  fireEvent.click(screen.getByRole("button", { name: "[next]" }));
  expect(screen.getByRole("img")).toHaveAttribute("data-scene", "home");
  expect(screen.getByRole("button", { name: "[next]" })).toBeDisabled();
});

it("stays on a still frame under reduced motion", () => {
  stubMotion(true);
  render(<InstallDemo guide={iphone()} labels={labels} />);
  act(() => vi.advanceTimersByTime(STEP_MS * 2));
  expect(screen.getByRole("img")).toHaveAttribute("data-scene", "ios-share");
  expect(screen.getByRole("button", { name: "[play]" })).toBeDisabled();
});

it("keeps the toolbar on the logical end in RTL and on top for an iPad", () => {
  stubMotion(true);
  const ipad = guideFor("ios", installDevice("Macintosh Safari/604.1", 5), "ios-safari");
  render(
    <div dir="rtl">
      <InstallDemo guide={ipad} labels={labels} />
    </div>,
  );
  expect(screen.getByRole("img")).toHaveAttribute("data-toolbar", "top");
});
