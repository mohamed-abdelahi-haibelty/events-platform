import { afterEach, describe, expect, it, vi } from "vitest";

import { buildWorkerEvent, createWorkerReporter, envelopeEndpoint, parseStack } from "./report";

const RELEASE = "a".repeat(40);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("envelopeEndpoint", () => {
  it("derives the envelope URL from a DSN and refuses anything else", () => {
    expect(envelopeEndpoint("https://key123@o1.ingest.de.sentry.io/456")).toBe(
      "https://o1.ingest.de.sentry.io/api/456/envelope/?sentry_key=key123&sentry_version=7",
    );
    expect(envelopeEndpoint("http://key@host/1")).toBeNull();
    expect(envelopeEndpoint("https://host/1")).toBeNull();
    expect(envelopeEndpoint("not a url")).toBeNull();
  });
});

describe("parseStack", () => {
  it("reads V8 and WebKit frames, innermost last", () => {
    expect(
      parseStack(
        "TypeError: x\n    at handle (https://e.example/sw.js:1:200)\n    at https://e.example/sw.js:1:50",
      ),
    ).toEqual([
      { filename: "https://e.example/sw.js", lineno: 1, colno: 50, in_app: true },
      {
        function: "handle",
        filename: "https://e.example/sw.js",
        lineno: 1,
        colno: 200,
        in_app: true,
      },
    ]);
    expect(parseStack("handle@https://e.example/sw.js:2:9")).toEqual([
      {
        function: "handle",
        filename: "https://e.example/sw.js",
        lineno: 2,
        colno: 9,
        in_app: true,
      },
    ]);
  });
});

describe("buildWorkerEvent", () => {
  it("applies the page allowlist: the message is redacted, release and environment kept", () => {
    const event = buildWorkerEvent(
      new TypeError("failed for someone@example.com"),
      { release: RELEASE, environment: "production" },
      "b".repeat(32),
    );
    expect(event).toMatchObject({
      release: RELEASE,
      environment: "production",
      level: "error",
      exception: { values: [{ type: "TypeError", value: "[redacted]" }] },
    });
    expect(JSON.stringify(event)).not.toContain("someone@example.com");
  });
});

describe("createWorkerReporter", () => {
  it("posts one envelope per error, and at most five per worker lifetime", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null)));
    vi.stubGlobal("fetch", fetchMock);
    const report = createWorkerReporter({
      dsn: "https://key@o1.ingest.de.sentry.io/9",
      release: RELEASE,
      environment: "preview",
    });
    for (let i = 0; i < 7; i += 1) await report(new Error("boom"));
    expect(fetchMock).toHaveBeenCalledTimes(5);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/api/9/envelope/");
    const [, item, payload] = String(init.body).split("\n");
    expect(JSON.parse(item ?? "")).toEqual({ type: "event" });
    expect(JSON.parse(payload ?? "")).toMatchObject({ environment: "preview" });
  });
});
