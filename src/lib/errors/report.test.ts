import { beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  Reflect.deleteProperty(globalThis, "__eventsPlatformErrorReporting");
});

describe("reportError", () => {
  it("shares the runtime adapter across independently bundled module instances", async () => {
    vi.resetModules();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const first = await import("./report");
    const capture = vi.fn();
    first.setErrorReporter(capture);
    vi.resetModules();
    const second = await import("./report");
    const error = new Error("action bundle failure");
    second.reportError(error, { boundary: "action" });
    expect(capture).toHaveBeenCalledExactlyOnceWith(error, { boundary: "action" });
  });
  it("queues early errors and reports the same object only once", async () => {
    vi.resetModules();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { reportError, setErrorReporter } = await import("./report");
    const error = new Error("private detail");
    const capture = vi.fn();
    reportError(error, { boundary: "segment", route: "/fr/profil?token=secret" });
    reportError(error, { boundary: "segment" });
    setErrorReporter(capture);
    expect(capture).toHaveBeenCalledExactlyOnceWith(error, {
      boundary: "segment",
      route: "/fr/profil?token=secret",
    });
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(console.error).not.toHaveBeenCalledWith(expect.stringContaining("private detail"));
    expect(console.error).not.toHaveBeenCalledWith(expect.stringContaining("token=secret"));
  });

  it("isolates an SDK failure from the user's recovery flow", async () => {
    vi.resetModules();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { reportError, setErrorReporter } = await import("./report");
    setErrorReporter(() => {
      throw new Error("SDK unavailable");
    });
    expect(() => reportError(new Error("original"))).not.toThrow();
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining("error_reporting_unavailable"),
    );
  });

  it("tells the loader when an error waits for the SDK, from any module instance", async () => {
    vi.resetModules();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const loader = await import("./report");
    const onQueued = vi.fn();
    expect(loader.hasQueuedErrors()).toBe(false);
    loader.onErrorQueued(onQueued);
    vi.resetModules();
    const boundary = await import("./report");
    boundary.reportError(new Error("first"), { boundary: "segment" });
    expect(onQueued).toHaveBeenCalledOnce();
    expect(loader.hasQueuedErrors()).toBe(true);
    loader.setErrorReporter(vi.fn());
    expect(loader.hasQueuedErrors()).toBe(false);
    boundary.reportError(new Error("delivered directly"));
    expect(onQueued).toHaveBeenCalledOnce();
  });
});
