import { describe, expect, it, vi } from "vitest";

import { logger } from "./logger";

/** Every line the logger printed, parsed. */
function captureLines() {
  const lines: Record<string, unknown>[] = [];
  const record = (line: unknown) => lines.push(JSON.parse(String(line)) as Record<string, unknown>);
  vi.spyOn(console, "log").mockImplementation(record);
  vi.spyOn(console, "warn").mockImplementation(record);
  vi.spyOn(console, "error").mockImplementation(record);
  return lines;
}

describe("logger", () => {
  it("writes one JSON line with the level, the event and the fields", () => {
    const lines = captureLines();

    logger.info("registration_created", { eventId: "evt_1", registrationId: "reg_1" });

    expect(lines).toEqual([
      expect.objectContaining({
        level: "info",
        event: "registration_created",
        eventId: "evt_1",
        registrationId: "reg_1",
        time: expect.any(String),
      }),
    ]);
  });

  it("redacts personal data, codes, tokens and bodies, however the key is spelled", () => {
    const lines = captureLines();

    logger.warn("sign_in_failed", {
      email: "sara@example.com",
      userEmail: "sara@example.com",
      phone_number: "+22212345678",
      firstName: "Sara",
      last_name: "Al Harbi",
      name: "Sara Al Harbi",
      code: "123456",
      otp: "123456",
      accessToken: "tok",
      password: "secret",
      Authorization: "Bearer x",
      cookie: "session=1",
      body: { anything: true },
      input: { email: "sara@example.com" },
      userId: "usr_1",
    });

    const [line] = lines;
    const printed = JSON.stringify(line);
    for (const value of ["sara@example.com", "+22212345678", "Sara", "123456", "tok", "Bearer"]) {
      expect(printed).not.toContain(value);
    }
    expect(line).toMatchObject({ userId: "[redacted]", email: "[redacted]", body: "[redacted]" });
  });

  it("redacts nested objects and arrays", () => {
    const lines = captureLines();

    logger.info("export_done", {
      rows: [{ email: "a@example.com", eventId: "evt_1" }],
      context: { phone: "+222" },
    });

    expect(lines[0]).toMatchObject({
      rows: [{ email: "[redacted]", eventId: "evt_1" }],
      context: { phone: "[redacted]" },
    });
  });

  it("removes free text and user identifiers from errors", () => {
    const lines = captureLines();

    logger.error("unexpected_error", {
      error: new TypeError("sara@example.test"),
      userId: "user-1",
    });

    expect(lines[0]).toMatchObject({
      level: "error",
      error: "[redacted]",
      userId: "[redacted]",
    });
  });

  it("adds bound fields such as the request id to every line of a child logger", () => {
    const lines = captureLines();
    const log = logger.child({ requestId: "req_1" });

    log.info("a");
    log.error("b");

    expect(lines.map((line) => line.requestId)).toEqual(["req_1", "req_1"]);
  });
});
