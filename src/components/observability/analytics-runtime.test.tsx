// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  locale: "fr",
  pathname: "/",
  callbacks: [] as ((metric: unknown) => void)[],
  capture: vi.fn(),
}));
vi.mock("next/web-vitals", () => ({
  useReportWebVitals: (callback: (metric: unknown) => void) => {
    state.callbacks.push(callback);
  },
}));
vi.mock("next-intl", () => ({ useLocale: () => state.locale }));
vi.mock("@/lib/i18n/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("@/lib/analytics/posthog", () => ({ initializeAnalytics: vi.fn() }));
vi.mock("@/lib/analytics/track", () => ({ track: state.capture }));

describe("manual analytics lifecycle", () => {
  it("reports page views once under Strict Mode and observes a locale-only change", async () => {
    vi.resetModules();
    state.capture.mockClear();
    state.locale = "fr";
    window.history.replaceState(null, "", "/fr?token=secret");
    const { default: Runtime } = await import("./analytics-runtime");
    const { rerender } = render(
      <StrictMode>
        <Runtime />
      </StrictMode>,
    );
    expect(state.capture).toHaveBeenCalledExactlyOnceWith("$pageview", {
      route: "/",
      locale: "fr",
    });
    state.locale = "ar";
    window.history.replaceState(null, "", "/ar");
    rerender(
      <StrictMode>
        <Runtime />
      </StrictMode>,
    );
    expect(state.capture).toHaveBeenLastCalledWith("$pageview", { route: "/", locale: "ar" });
    expect(state.capture).toHaveBeenCalledTimes(2);
  });

  it.each([
    [0.099, true],
    [0.1, false],
    [0.9, false],
  ])("samples ten percent of documents (draw %s)", async (draw, sampled) => {
    vi.resetModules();
    vi.spyOn(Math, "random").mockReturnValue(draw);
    state.capture.mockClear();
    state.callbacks.length = 0;
    state.locale = "fr";
    const { default: Runtime } = await import("./analytics-runtime");
    render(<Runtime />);
    state.capture.mockClear();
    state.callbacks[0]?.({
      name: "LCP",
      value: 1200,
      rating: "good",
      navigationURL: "https://example.com/ar/contact?email=sara@example.com",
      entries: [{ name: "Sara" }],
    });
    if (sampled)
      expect(state.capture).toHaveBeenCalledExactlyOnceWith("web_vital", {
        route: "/contact",
        locale: "ar",
        name: "LCP",
        value: 1200,
        rating: "good",
      });
    else expect(state.capture).not.toHaveBeenCalled();
  });
});
