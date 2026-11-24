import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";

import { AppError } from "../errors/app-error";
import { ERROR_CODES } from "../errors/codes";
import { beforeSend } from "./privacy";

describe("Sentry outbound privacy", () => {
  it.each(ERROR_CODES.filter((code) => code !== "UNEXPECTED"))(
    "drops expected %s errors, including errors deserialised across a boundary",
    (code) => {
      expect(beforeSend({ type: undefined }, { originalException: new AppError(code) })).toBeNull();
      expect(beforeSend({ type: undefined }, { originalException: { code } })).toBeNull();
    },
  );

  it("removes free text and personal data while retaining source-map frame coordinates", () => {
    const event: ErrorEvent = {
      type: undefined,
      event_id: "a".repeat(32),
      release: "b".repeat(40),
      environment: "preview",
      message: "Sara Al Harbi sara@example.com +222 12 34 56 78",
      exception: {
        values: [
          {
            type: "TypeError",
            value: "Sara Al Harbi sara@example.com +22212345678 token=secret",
            stacktrace: {
              frames: [
                {
                  filename: "https://preview.example.com/_next/static/chunks/app.js?token=secret",
                  function: "submitForm",
                  lineno: 42,
                  colno: 7,
                  in_app: true,
                  vars: { firstName: "Sara" },
                  context_line: "const email = 'sara@example.com'",
                },
              ],
            },
          },
        ],
      },
      user: {
        id: "0195b098-2a63-7000-8000-000000000001",
        email: "sara@example.com",
        ip_address: "1.2.3.4",
        username: "Sara",
      },
      request: {
        url: "https://example.com/fr/profil?token=secret",
        headers: { authorization: "Bearer secret" },
        data: { name: "Sara" },
        cookies: { session: "secret" },
      },
      extra: { body: "Sara", sql: "sara@example.com" },
      contexts: { arbitrary: { name: "Sara" } },
      breadcrumbs: [{ message: "Sara", data: { phone: "+22212345678" } }],
      tags: {
        route: "/fr/profil?token=secret",
        locale: "fr",
        role: "user",
        action: "profile.save",
        email: "sara@example.com",
      },
      transaction: "/card/secret",
    };
    const clean = beforeSend(event, {});
    const json = JSON.stringify(clean);
    for (const secret of ["Sara", "sara@example.com", "222", "secret", "1.2.3.4", "Bearer"]) {
      expect(json).not.toContain(secret);
    }
    expect(clean).toMatchObject({
      release: event.release,
      environment: "preview",
      exception: {
        values: [
          {
            type: "TypeError",
            value: "[redacted]",
            stacktrace: {
              frames: [
                {
                  filename: "https://preview.example.com/_next/static/chunks/app.js",
                  lineno: 42,
                  colno: 7,
                },
              ],
            },
          },
        ],
      },
      tags: { route: "/profile", locale: "fr", role: "user", action: "profile.save" },
    });
    expect(clean).not.toHaveProperty("user");
    expect(clean).not.toHaveProperty("request");
    expect(clean).not.toHaveProperty("extra");
    expect(clean).not.toHaveProperty("breadcrumbs");
  });

  it("drops framework control flow and extension noise, but retains unexpected failures", () => {
    for (const digest of ["NEXT_REDIRECT;replace;/fr;307;", "NEXT_HTTP_ERROR_FALLBACK;404"]) {
      expect(beforeSend({ type: undefined }, { originalException: { digest } })).toBeNull();
    }
    expect(
      beforeSend(
        {
          type: undefined,
          exception: {
            values: [
              { stacktrace: { frames: [{ filename: "chrome-extension://abc/injected.js" }] } },
            ],
          },
        },
        {},
      ),
    ).toBeNull();
    expect(
      beforeSend(
        {
          type: undefined,
          exception: { values: [{ type: "Error", value: "database unavailable" }] },
        },
        { originalException: new Error("database unavailable") },
      ),
    ).not.toBeNull();
  });
});

it("allowlists scanner sync counts and strips every other breadcrumb field", () => {
  const clean = beforeSend(
    {
      type: undefined,
      breadcrumbs: [
        { category: "scanner.sync", data: { count: 2, name: "Aïcha" }, message: "private" },
        { category: "scanner.sync", data: { count: 101 } },
        { category: "navigation", data: { count: 1 } },
      ],
    },
    {},
  );
  expect(clean?.breadcrumbs).toEqual([{ category: "scanner.sync", data: { count: 2 } }]);
});
