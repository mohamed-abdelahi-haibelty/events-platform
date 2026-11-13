import { describe, expect, it, vi } from "vitest";

describe("reportError", () => {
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
});
