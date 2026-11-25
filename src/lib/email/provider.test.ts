import { describe, expect, test, vi } from "vitest";

import {
  createResendTransport,
  formatSender,
  isRecipientAllowed,
  selectTransportKind,
  type EmailMessage,
} from "./provider";

vi.mock("server-only", () => ({}));

const message: EmailMessage = {
  to: "person@example.test",
  subject: "Subject",
  html: "<p>Body</p>",
  text: "Body",
  template: "verification-code",
  payload: {},
  idempotencyKey: "outbox-row-id",
};

const respond = (status: number, body: unknown) =>
  vi.fn<typeof fetch>(async () => Response.json(body, { status }));

const transport = (fetchImpl: typeof fetch) =>
  createResendTransport({ apiKey: "re_test", from: "Sender <a@example.test>", fetch: fetchImpl });

describe("transport selection", () => {
  test("development, test and e2e capture email; preview and production use Resend", () => {
    expect(selectTransportKind({ APP_ENV: "development" })).toBe("test-mailbox");
    expect(selectTransportKind({ APP_ENV: "test" })).toBe("test-mailbox");
    expect(selectTransportKind({ APP_ENV: "preview", E2E_TEST_MODE: true })).toBe("test-mailbox");
    expect(selectTransportKind({ APP_ENV: "preview" })).toBe("resend");
    expect(selectTransportKind({ APP_ENV: "production" })).toBe("resend");
  });
});

describe("preview allow-list", () => {
  test("preview sends only to allow-listed addresses, ignoring case and spaces", () => {
    const env = { APP_ENV: "preview" as const, EMAIL_ALLOWLIST: ["Owner@Example.test"] };
    expect(isRecipientAllowed(env, " owner@example.TEST ")).toBe(true);
    expect(isRecipientAllowed(env, "someone@example.test")).toBe(false);
  });

  test("preview without an allow-list sends to nobody", () => {
    expect(isRecipientAllowed({ APP_ENV: "preview" }, "owner@example.test")).toBe(false);
  });

  test("other environments are not restricted by the allow-list", () => {
    expect(isRecipientAllowed({ APP_ENV: "production" }, "someone@example.test")).toBe(true);
    expect(isRecipientAllowed({ APP_ENV: "test", EMAIL_ALLOWLIST: [] }, "a@example.test")).toBe(
      true,
    );
  });
});

describe("Resend transport", () => {
  test("posts one message with the idempotency key and reports it sent", async () => {
    const fetchImpl = respond(200, { id: "provider-id" });
    await expect(transport(fetchImpl)(message)).resolves.toEqual({ status: "sent" });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://api.resend.com/emails");
    expect(new Headers(init?.headers).get("Idempotency-Key")).toBe("outbox-row-id");
    expect(JSON.parse(String(init?.body))).toEqual({
      from: "Sender <a@example.test>",
      to: ["person@example.test"],
      subject: "Subject",
      html: "<p>Body</p>",
      text: "Body",
    });
  });

  test("passes a reply-to address when the message has one", async () => {
    const fetchImpl = respond(200, { id: "provider-id" });
    await transport(fetchImpl)({ ...message, replyTo: "sponsor@example.test" });
    const [, init] = fetchImpl.mock.calls[0] ?? [];
    expect(JSON.parse(String(init?.body))).toMatchObject({ reply_to: "sponsor@example.test" });
  });

  test("outages, rate limits and key problems are retryable", async () => {
    for (const [status, name] of [
      [500, "application_error"],
      [503, "service_unavailable"],
      [429, "daily_quota_exceeded"],
      [401, "validation_error"],
      [403, "suspended_api_key"],
      [409, "concurrent_idempotent_requests"],
    ] as const) {
      await expect(transport(respond(status, { name }))(message)).resolves.toEqual({
        status: "failed",
        kind: "retryable",
        reason: `http_${status}_${name}`,
      });
    }
  });

  test("a refused email is a permanent failure", async () => {
    await expect(
      transport(respond(422, { name: "missing_required_field" }))(message),
    ).resolves.toMatchObject({ kind: "permanent", reason: "http_422_missing_required_field" });
    await expect(
      transport(respond(403, { name: "validation_error" }))(message),
    ).resolves.toMatchObject({ kind: "permanent" });
  });

  test("the reason never echoes provider text, which may contain the recipient", async () => {
    const result = await transport(
      respond(400, { name: "person@example.test is invalid", message: "person@example.test" }),
    )(message);
    expect(result).toEqual({ status: "failed", kind: "permanent", reason: "http_400" });
  });

  test("a timeout or network error does not throw and is retryable", async () => {
    const hanging = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)),
        ),
    );
    const slow = createResendTransport({
      apiKey: "re_x",
      from: "a@b.test",
      timeoutMs: 10,
      fetch: hanging,
    });
    await expect(slow(message)).resolves.toEqual({
      status: "failed",
      kind: "retryable",
      reason: "timeout",
    });
    const offline = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(transport(offline)(message)).resolves.toMatchObject({ reason: "network" });
  });

  test("missing configuration keeps the email for later instead of calling Resend", async () => {
    const fetchImpl = respond(200, {});
    const unconfigured = createResendTransport({
      apiKey: undefined,
      from: "a@b.test",
      fetch: fetchImpl,
    });
    await expect(unconfigured(message)).resolves.toEqual({
      status: "failed",
      kind: "retryable",
      reason: "not_configured",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

test("preview E2E captures synthetic mail while ordinary preview still enforces its allowlist", () => {
  expect(
    isRecipientAllowed(
      { APP_ENV: "preview", E2E_TEST_MODE: true, EMAIL_ALLOWLIST: [] },
      "fixture@example.test",
    ),
  ).toBe(true);
});

describe("formatSender", () => {
  test.each([
    ["noreply@events.mr", '"Events.mr" <noreply@events.mr>'],
    ["Platform <noreply@events.mr>", '"Events.mr" <noreply@events.mr>'],
    [" Old name <noreply@events.mr> ", '"Events.mr" <noreply@events.mr>'],
  ])("shows the product name for %s", (configured, expected) => {
    expect(formatSender(configured)).toBe(expected);
  });
});
