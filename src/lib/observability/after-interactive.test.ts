// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { afterInteractive } from "./after-interactive";

describe("deferred telemetry", () => {
  it("does no work before page load and runs once after the first interaction", () => {
    vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
    const run = vi.fn();
    const cancel = afterInteractive(run);
    window.dispatchEvent(new Event("pointerdown"));
    expect(run).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("load"));
    window.dispatchEvent(new Event("keydown"));
    window.dispatchEvent(new Event("pointerdown"));
    expect(run).toHaveBeenCalledTimes(1);
    cancel();
  });

  it("cancels a pending loader when its component unmounts", () => {
    vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
    const run = vi.fn();
    afterInteractive(run)();
    window.dispatchEvent(new Event("load"));
    window.dispatchEvent(new Event("pointerdown"));
    expect(run).not.toHaveBeenCalled();
  });
});
