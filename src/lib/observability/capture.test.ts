import * as Sentry from "@sentry/nextjs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { onRequestError } from "../../instrumentation";
import { reportError } from "../errors/report";
import { installErrorReporter } from "./capture";
import { sentryOptions } from "./sentry-options";

afterEach(async () => {
  await Sentry.close();
});

describe("Sentry SDK capture pipeline", () => {
  it("sends scoped action context and request failures through outbound scrubbing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("APP_ENV", "preview");
    vi.stubEnv("SENTRY_DSN", "https://public@errors.example.com/1");
    const envelopes: unknown[] = [];
    Sentry.init({
      ...sentryOptions,
      dsn: process.env.SENTRY_DSN,
      release: "a".repeat(40),
      environment: "preview",
      transport: () => ({
        send: async (envelope: unknown) => {
          envelopes.push(envelope);
          return { statusCode: 200 };
        },
        flush: async () => true,
      }),
    });
    expect(Sentry.getClient()?.getDataCollectionOptions().userInfo).toBe(false);
    const keepDeliveryAlive = vi.fn();
    installErrorReporter(keepDeliveryAlive);
    reportError(new Error("Sara sara@example.com +22212345678 token=secret"), {
      route: "/fr/profil?token=secret",
      locale: "fr",
      role: "admin",
      action: "profile.save",
      userId: "0195b098-2a63-7000-8000-000000000001",
      boundary: "action",
      inputKeys: ["email"],
    });
    await onRequestError(
      new TypeError("request body Sara"),
      {
        path: "/ar/contact?email=sara@example.com",
        method: "POST",
        headers: { authorization: "Bearer secret", cookie: "token=secret" },
      },
      {
        routerKind: "App Router",
        routePath: "/[locale]/contact",
        routeType: "route",
        revalidateReason: undefined,
      },
    );
    await Sentry.flush(2000);
    expect(keepDeliveryAlive).toHaveBeenCalledTimes(1);
    const json = JSON.stringify(envelopes);
    expect(json).toContain('"release":"' + "a".repeat(40) + '"');
    expect(json).toContain('"route":"/profile"');
    expect(json).toContain('"action":"profile.save"');
    expect(json).toContain('"route":"/contact"');
    expect(json).toContain('"lineno":');
    expect(json.match(/"user":/g)).toHaveLength(1);
    for (const secret of [
      "Sara",
      "sara@example.com",
      "+22212345678",
      "Bearer secret",
      "token=secret",
      '"headers":',
      '"data":',
    ]) {
      expect(json).not.toContain(secret);
    }
  });
});
